import { escalationAlert, sendEmail } from "./email";
import { businessMsBetween } from "./routing";
import type { Env, SubmissionRow } from "./types";

/**
 * Runs on the cron trigger (hourly). Any submission still "new" after
 * ESCALATE_AFTER_BUSINESS_HOURS weekday hours gets one escalation email.
 * Meter reads are skipped: they need no follow-up.
 */
export async function escalateStale(env: Env, now = new Date()): Promise<number> {
  const hours = Number(env.ESCALATE_AFTER_BUSINESS_HOURS) || 24;
  // Cheap pre-filter: anything newer than `hours` wall-clock hours can't be overdue yet.
  const cutoff = new Date(now.getTime() - hours * 3_600_000).toISOString();
  const { results } = await env.DB.prepare(
    `SELECT * FROM submissions
     WHERE status = 'new' AND escalated_at IS NULL AND type != 'meter' AND created_at < ?
     ORDER BY created_at LIMIT 100`,
  )
    .bind(cutoff)
    .all<SubmissionRow>();

  let count = 0;
  for (const row of results) {
    if (businessMsBetween(new Date(row.created_at), now) < hours * 3_600_000) continue;
    const t = now.toISOString();
    await env.DB.batch([
      env.DB.prepare("UPDATE submissions SET escalated_at = ? WHERE id = ?").bind(t, row.id),
      env.DB.prepare("INSERT INTO notes (submission_id, created_at, author, body) VALUES (?, ?, 'system', ?)").bind(
        row.id,
        t,
        `Escalated to ${env.ESCALATION_EMAIL}: no follow-up after ${hours} business hours.`,
      ),
    ]);
    await sendEmail(env, escalationAlert(env, row, hours));
    count++;
  }
  return count;
}
