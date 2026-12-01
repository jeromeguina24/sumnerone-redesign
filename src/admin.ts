import { json } from "./http";
import { FORM_TYPES, SOLUTIONS, STATUSES, type Env, type FormType, type Status, type SubmissionRow } from "./types";
import { clean } from "./validate";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isJson(request: Request): boolean {
  // Requiring a JSON content type means a cross-site page can't submit these with a plain
  // HTML form: the browser would need a CORS preflight, which this API never approves.
  return (request.headers.get("Content-Type") ?? "").includes("application/json");
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  if (!isJson(request)) return null;
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function listFilters(url: URL): { where: string; binds: unknown[] } {
  const clauses: string[] = [];
  const binds: unknown[] = [];
  const status = url.searchParams.get("status");
  const type = url.searchParams.get("type");
  const q = clean(url.searchParams.get("q") ?? "", 100);
  if (status && STATUSES.includes(status as Status)) {
    clauses.push("status = ?");
    binds.push(status);
  } else if (status !== "all") {
    clauses.push("status != 'spam'");
  }
  if (type && FORM_TYPES.includes(type as FormType)) {
    clauses.push("type = ?");
    binds.push(type);
  }
  if (q) {
    clauses.push("(name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR organization LIKE ? ESCAPE '\\' OR message LIKE ? ESCAPE '\\')");
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    binds.push(like, like, like, like);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", binds };
}

function csvCell(value: unknown): string {
  let s = value == null ? "" : String(value);
  // Stop spreadsheet apps from treating visitor text as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function handleAdmin(request: Request, env: Env, url: URL, staff: string): Promise<Response> {
  const path = url.pathname.replace(/^\/api\/admin/, "") || "/";
  const method = request.method;
  const now = () => new Date().toISOString();

  if (path === "/me" && method === "GET") return json({ email: staff });

  if (path === "/submissions" && method === "GET") {
    const { where, binds } = listFilters(url);
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 50, 1), 200);
    const offset = Math.max(Number(url.searchParams.get("offset")) || 0, 0);
    const rows = await env.DB.prepare(
      `SELECT id, created_at, type, status, name, organization, email, zip, solution, branch, assignee, escalated_at
       FROM submissions ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    )
      .bind(...binds, limit, offset)
      .all();
    const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM submissions ${where}`)
      .bind(...binds)
      .first<{ n: number }>();
    const counts = await env.DB.prepare("SELECT status, COUNT(*) AS n FROM submissions GROUP BY status").all<{
      status: string;
      n: number;
    }>();
    return json({ items: rows.results, total: total?.n ?? 0, counts: counts.results });
  }

  if (path === "/export.csv" && method === "GET") {
    const { where, binds } = listFilters(url);
    const { results } = await env.DB.prepare(`SELECT * FROM submissions ${where} ORDER BY created_at DESC LIMIT 10000`)
      .bind(...binds)
      .all<SubmissionRow>();
    const cols = ["id", "created_at", "type", "status", "name", "email", "phone", "organization", "zip", "solution",
      "branch", "assignee", "message", "details", "context"] as const;
    const lines = [cols.join(","), ...results.map((r) => cols.map((c) => csvCell(r[c])).join(","))];
    return new Response(lines.join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="submissions-${now().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const one = path.match(/^\/submissions\/([0-9a-f-]{36})(\/notes)?$/);
  if (one) {
    const id = one[1];
    const row = await env.DB.prepare("SELECT * FROM submissions WHERE id = ?").bind(id).first<SubmissionRow>();
    if (!row) return json({ error: "Not found." }, 404);

    if (!one[2] && method === "GET") {
      const notes = await env.DB.prepare(
        "SELECT id, created_at, author, body FROM notes WHERE submission_id = ? ORDER BY created_at, id",
      )
        .bind(id)
        .all();
      return json({ ...row, details: JSON.parse(row.details), context: JSON.parse(row.context), notes: notes.results });
    }

    if (!one[2] && method === "PATCH") {
      const body = await readJson(request);
      if (!body) return json({ error: "Expected JSON." }, 415);
      const changes: string[] = [];
      const stmts: D1PreparedStatement[] = [];
      const t = now();
      if (body.status !== undefined) {
        if (!STATUSES.includes(body.status as Status)) return json({ error: "Unknown status." }, 422);
        if (body.status !== row.status) {
          stmts.push(env.DB.prepare("UPDATE submissions SET status = ?, updated_at = ? WHERE id = ?").bind(body.status, t, id));
          changes.push(`Status: ${row.status} → ${body.status}`);
        }
      }
      if (body.assignee !== undefined) {
        const assignee = clean(body.assignee, 200).toLowerCase();
        if (assignee && !EMAIL_RE.test(assignee)) return json({ error: "Assignee must be an email address." }, 422);
        if (assignee !== (row.assignee ?? "")) {
          stmts.push(env.DB.prepare("UPDATE submissions SET assignee = ?, updated_at = ? WHERE id = ?").bind(assignee || null, t, id));
          changes.push(`Assigned to ${assignee || "nobody"}`);
        }
      }
      for (const c of changes) {
        stmts.push(env.DB.prepare("INSERT INTO notes (submission_id, created_at, author, body) VALUES (?, ?, ?, ?)").bind(id, t, staff, c));
      }
      if (stmts.length) await env.DB.batch(stmts);
      return json({ ok: true, changed: changes.length });
    }

    if (one[2] && method === "POST") {
      const body = await readJson(request);
      const text = clean(body?.body, 4000);
      if (!text) return json({ error: "Note is empty." }, 422);
      const t = now();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO notes (submission_id, created_at, author, body) VALUES (?, ?, ?, ?)").bind(id, t, staff, text),
        env.DB.prepare("UPDATE submissions SET updated_at = ? WHERE id = ?").bind(t, id),
      ]);
      return json({ ok: true }, 201);
    }
  }

  if (path === "/rules" && method === "GET") {
    const { results } = await env.DB.prepare("SELECT * FROM routing_rules ORDER BY priority, id").all();
    return json({ items: results, defaults: { branch: env.DEFAULT_BRANCH, assignee: env.DEFAULT_ASSIGNEE_EMAIL } });
  }

  if (path === "/rules" && method === "POST") {
    const body = await readJson(request);
    if (!body) return json({ error: "Expected JSON." }, 415);
    const formType = clean(body.form_type, 20) || null;
    const solution = clean(body.solution, 20) || null;
    const zipPrefix = clean(body.zip_prefix, 5) || null;
    const branch = clean(body.branch, 100);
    const assignee = clean(body.assignee_email, 200).toLowerCase();
    const priority = Number.isInteger(body.priority) ? (body.priority as number) : 100;
    if (formType && !FORM_TYPES.includes(formType as FormType)) return json({ error: "Unknown form type." }, 422);
    if (solution && !SOLUTIONS.includes(solution as (typeof SOLUTIONS)[number])) return json({ error: "Unknown solution." }, 422);
    if (zipPrefix && !/^\d{1,5}$/.test(zipPrefix)) return json({ error: "ZIP prefix must be 1–5 digits." }, 422);
    if (!branch) return json({ error: "Branch is required." }, 422);
    if (!EMAIL_RE.test(assignee)) return json({ error: "Assignee must be an email address." }, 422);
    await env.DB.prepare(
      "INSERT INTO routing_rules (form_type, solution, zip_prefix, branch, assignee_email, priority, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(formType, solution, zipPrefix, branch, assignee, priority, now())
      .run();
    return json({ ok: true }, 201);
  }

  const rule = path.match(/^\/rules\/(\d+)$/);
  if (rule && method === "DELETE") {
    await env.DB.prepare("DELETE FROM routing_rules WHERE id = ?").bind(Number(rule[1])).run();
    return json({ ok: true });
  }

  return json({ error: "Not found." }, 404);
}
