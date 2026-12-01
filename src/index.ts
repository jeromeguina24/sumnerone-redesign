import { handleAdmin } from "./admin";
import { getAdminEmail } from "./auth";
import { escalateStale } from "./escalate";
import { json } from "./http";
import { handleSubmit } from "./submit";
import type { Env } from "./types";

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
};

function withHeaders(res: Response): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname === "/api/config" && request.method === "GET") {
    return json({ turnstileSiteKey: env.TURNSTILE_SITE_KEY });
  }

  if (url.pathname === "/api/submissions") {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, { Allow: "POST" });
    return handleSubmit(request, env, ctx);
  }

  if (url.pathname === "/api/admin" || url.pathname.startsWith("/api/admin/")) {
    const staff = await getAdminEmail(request, env);
    if (!staff) return json({ error: "Sign in required." }, 401);
    return handleAdmin(request, env, url, staff);
  }

  if (url.pathname.startsWith("/api/")) return json({ error: "Not found." }, 404);

  // Everything else is the static site in /public.
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    try {
      return withHeaders(await route(request, env, ctx));
    } catch (err) {
      console.error(err);
      return withHeaders(json({ error: "Something went wrong on our side. Please try again or call us." }, 500));
    }
  },

  async scheduled(_event, env, ctx): Promise<void> {
    ctx.waitUntil(escalateStale(env).then((n) => console.log(`[escalate] ${n} submission(s) escalated`)));
  },
} satisfies ExportedHandler<Env>;
