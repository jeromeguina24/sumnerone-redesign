import { assigneeAlert, sendEmail, visitorConfirmation } from "./email";
import { json } from "./http";
import { pickRoute } from "./routing";
import type { Env, RoutingRule, SubmissionRow } from "./types";
import { validateSubmission } from "./validate";

const RATE_LIMIT = 5; // submissions per IP...
const RATE_WINDOW_MIN = 10; // ...per this many minutes

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function verifyTurnstile(env: Env, token: string, ip: string | null): Promise<boolean> {
  if (!token) return false;
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET_KEY);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
  if (!res.ok) return false;
  const data = (await res.json()) as { success?: boolean };
  return data.success === true;
}

export async function handleSubmit(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (!(request.headers.get("Content-Type") ?? "").includes("application/json")) {
    return json({ error: "Expected JSON." }, 415);
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  // Honeypot: a hidden field people never see. Bots that fill it get a fake success.
  if (typeof body.website === "string" && body.website.trim() !== "") {
    return json({ ok: true, reference: "RECEIVED" });
  }

  const result = validateSubmission(body);
  if (!result.ok) return json({ error: "Please check the highlighted fields.", fields: result.errors }, 422);
  const sub = result.value;

  const ip = request.headers.get("CF-Connecting-IP");
  const ipHash = ip ? await sha256(`${env.IP_HASH_SALT}:${ip}`) : null;

  if (ipHash) {
    const since = new Date(Date.now() - RATE_WINDOW_MIN * 60_000).toISOString();
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE ip_hash = ? AND created_at > ?")
      .bind(ipHash, since)
      .first<{ n: number }>();
    if ((recent?.n ?? 0) >= RATE_LIMIT) {
      return json({ error: "Too many requests from your network. Please try again in a few minutes, or call us." }, 429);
    }
  }

  if (!(await verifyTurnstile(env, String(body.turnstileToken ?? ""), ip))) {
    return json({ error: "We couldn't confirm you're not a bot. Please try again." }, 403);
  }

  const { results: rules } = await env.DB.prepare("SELECT * FROM routing_rules").all<RoutingRule>();
  const route = pickRoute(sub, rules, { branch: env.DEFAULT_BRANCH, assignee: env.DEFAULT_ASSIGNEE_EMAIL });

  const now = new Date().toISOString();
  const row: SubmissionRow = {
    id: crypto.randomUUID(),
    created_at: now,
    updated_at: now,
    type: sub.type,
    status: "new",
    name: sub.name,
    email: sub.email,
    phone: sub.phone,
    organization: sub.organization,
    zip: sub.zip,
    solution: sub.solution,
    message: sub.message,
    details: JSON.stringify(sub.details),
    context: JSON.stringify(sub.context),
    branch: route.branch,
    assignee: route.assignee,
    escalated_at: null,
  };

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO submissions (id, created_at, updated_at, type, status, name, email, phone, organization, zip,
         solution, message, details, context, branch, assignee, ip_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      row.id, row.created_at, row.updated_at, row.type, row.status, row.name, row.email, row.phone,
      row.organization, row.zip, row.solution, row.message, row.details, row.context, row.branch,
      row.assignee, ipHash,
    ),
    env.DB.prepare("INSERT INTO notes (submission_id, created_at, author, body) VALUES (?, ?, 'system', ?)").bind(
      row.id,
      now,
      route.ruleId
        ? `Routed to ${route.assignee} (${route.branch}) by rule #${route.ruleId}.`
        : `No routing rule matched; sent to the default inbox ${route.assignee}.`,
    ),
  ]);

  // Send emails after responding, so the visitor isn't kept waiting on the email provider.
  ctx.waitUntil(Promise.all([sendEmail(env, assigneeAlert(env, row)), sendEmail(env, visitorConfirmation(row))]));

  return json({ ok: true, reference: row.id.slice(0, 8).toUpperCase() }, 201);
}
