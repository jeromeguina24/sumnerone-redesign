import type { Env, SubmissionRow } from "./types";

export interface Email {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

/**
 * Send an email through Resend when RESEND_API_KEY is set; otherwise log it.
 * Logging keeps local development working without any email account.
 * To switch to Microsoft 365, replace the fetch below with a Microsoft Graph sendMail call.
 */
export async function sendEmail(env: Env, email: Email): Promise<void> {
  if (!env.RESEND_API_KEY) {
    console.log(`[email:not-sent] to=${email.to} subject=${JSON.stringify(email.subject)}\n${email.text}`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [email.to],
      subject: email.subject,
      text: email.text,
      ...(email.replyTo ? { reply_to: email.replyTo } : {}),
    }),
  });
  if (!res.ok) {
    console.error(`[email:failed] to=${email.to} status=${res.status} ${await res.text()}`);
  }
}

const TYPE_LABEL: Record<string, string> = {
  contact: "New conversation request",
  service: "Service request",
  supplies: "Supply order",
  meter: "Meter read",
};

export function typeLabel(type: string): string {
  return TYPE_LABEL[type] ?? type;
}

function adminLink(env: Env, id: string): string {
  return `${env.SITE_URL.replace(/\/$/, "")}/admin/#${id}`;
}

function summary(row: SubmissionRow): string {
  const details = JSON.parse(row.details || "{}") as Record<string, string>;
  const context = JSON.parse(row.context || "{}") as Record<string, string>;
  const lines = [
    `Name: ${row.name}`,
    `Organization: ${row.organization}`,
    `Email: ${row.email}`,
    row.phone ? `Phone: ${row.phone}` : "",
    row.zip ? `ZIP: ${row.zip}` : "",
    row.solution ? `Solution area: ${row.solution}` : "",
    ...Object.entries(details).map(([k, v]) => `${k}: ${v}`),
    context.chooserAnswer ? `\nThey told us: "${context.chooserAnswer}"` : "",
    context.page ? `Came from: ${context.page}${context.cta ? ` (clicked "${context.cta}")` : ""}` : "",
    row.message ? `\nMessage:\n${row.message}` : "",
  ];
  return lines.filter(Boolean).join("\n");
}

export function assigneeAlert(env: Env, row: SubmissionRow): Email {
  return {
    to: row.assignee ?? env.DEFAULT_ASSIGNEE_EMAIL,
    subject: `${typeLabel(row.type)}: ${row.organization}`,
    replyTo: row.email,
    text:
      `${typeLabel(row.type)} routed to you (${row.branch ?? "no branch"}).\n\n` +
      `${summary(row)}\n\n` +
      `Open it: ${adminLink(env, row.id)}\n` +
      `Reply to this email to answer ${row.name} directly.`,
  };
}

export function visitorConfirmation(row: SubmissionRow): Email {
  const intro: Record<string, string> = {
    contact: "Thanks for reaching out. A real person will read what you sent and get back to you within one business day.",
    service: "We've received your service request. Our service team will contact you to schedule help.",
    supplies: "We've received your supply order. We'll confirm it and let you know when it ships.",
    meter: "We've received your meter read. Thank you; no further action is needed.",
  };
  return {
    to: row.email,
    subject: `We received your ${typeLabel(row.type).toLowerCase()} (ref ${row.id.slice(0, 8)})`,
    text:
      `Hi ${row.name},\n\n${intro[row.type]}\n\n` +
      `Your reference number is ${row.id.slice(0, 8).toUpperCase()}.\n\n` +
      `SumnerOne`,
  };
}

export function escalationAlert(env: Env, row: SubmissionRow, hours: number): Email {
  return {
    to: env.ESCALATION_EMAIL,
    subject: `No follow-up after ${hours} business hours: ${row.organization}`,
    text:
      `This ${typeLabel(row.type).toLowerCase()} is still marked "new".\n` +
      `Assigned to: ${row.assignee ?? "nobody"} (${row.branch ?? "no branch"})\n` +
      `Received: ${row.created_at}\n\n` +
      `${summary(row)}\n\nOpen it: ${adminLink(env, row.id)}`,
  };
}
