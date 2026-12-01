export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;

  // Public config (wrangler.jsonc "vars")
  SITE_URL: string;
  TURNSTILE_SITE_KEY: string;
  EMAIL_FROM: string;
  DEFAULT_BRANCH: string;
  DEFAULT_ASSIGNEE_EMAIL: string;
  ESCALATION_EMAIL: string;
  ESCALATE_AFTER_BUSINESS_HOURS: string;
  ACCESS_TEAM_DOMAIN: string; // e.g. https://sumnerone.cloudflareaccess.com
  ACCESS_AUD: string; // Application Audience (AUD) tag from Cloudflare Access

  // Secrets (wrangler secret put / .dev.vars)
  TURNSTILE_SECRET_KEY: string;
  IP_HASH_SALT: string;
  RESEND_API_KEY?: string;
  DEV_ADMIN_EMAIL?: string; // local development only: skips Cloudflare Access
}

export const FORM_TYPES = ["contact", "service", "supplies", "meter"] as const;
export type FormType = (typeof FORM_TYPES)[number];

export const SOLUTIONS = ["print", "comms", "mail", "production", "technology", "inplant", "unsure"] as const;
export type Solution = (typeof SOLUTIONS)[number];

export const STATUSES = ["new", "contacted", "in_progress", "closed", "spam"] as const;
export type Status = (typeof STATUSES)[number];

export interface SubmissionContext {
  page?: string; // which site view the visitor came from
  cta?: string; // text of the button they clicked
  chooserStem?: string; // Start Here problem id
  chooserAnswer?: string; // the full sentence they built
}

export interface CleanSubmission {
  type: FormType;
  name: string;
  email: string;
  phone: string | null;
  organization: string;
  zip: string | null;
  solution: Solution | null;
  message: string | null;
  details: Record<string, string>;
  context: SubmissionContext;
}

export interface SubmissionRow {
  id: string;
  created_at: string;
  updated_at: string;
  type: FormType;
  status: Status;
  name: string;
  email: string;
  phone: string | null;
  organization: string;
  zip: string | null;
  solution: string | null;
  message: string | null;
  details: string;
  context: string;
  branch: string | null;
  assignee: string | null;
  escalated_at: string | null;
}

export interface RoutingRule {
  id: number;
  form_type: string | null;
  solution: string | null;
  zip_prefix: string | null;
  branch: string;
  assignee_email: string;
  priority: number;
}
