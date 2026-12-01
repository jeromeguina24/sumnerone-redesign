import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Env } from "./types";

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksFor = "";

/**
 * Returns the signed-in staff email, or null.
 *
 * In production, Cloudflare Access sits in front of /admin and /api/admin and adds a
 * signed JWT header to every request it lets through. We verify that JWT ourselves too,
 * so the API stays closed even if the Access policy is ever misconfigured.
 *
 * DEV_ADMIN_EMAIL (set only in .dev.vars) bypasses this for local development.
 */
export async function getAdminEmail(request: Request, env: Env): Promise<string | null> {
  if (env.DEV_ADMIN_EMAIL) {
    const host = new URL(request.url).hostname;
    if (host === "localhost" || host === "127.0.0.1") return env.DEV_ADMIN_EMAIL;
  }

  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null; // fail closed when not configured
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return null;

  // Accept the team domain with or without https:// and a trailing slash.
  const issuer = `https://${env.ACCESS_TEAM_DOMAIN.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  if (!jwks || jwksFor !== issuer) {
    jwks = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    jwksFor = issuer;
  }
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer, audience: env.ACCESS_AUD });
    return typeof payload.email === "string" ? payload.email.toLowerCase() : null;
  } catch {
    return null;
  }
}
