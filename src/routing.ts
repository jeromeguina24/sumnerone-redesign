import type { CleanSubmission, RoutingRule } from "./types";

export interface Route {
  branch: string;
  assignee: string;
  ruleId: number | null;
}

/**
 * Pick the routing rule for a submission.
 * A rule matches when each of its non-null columns matches; the rule with the most
 * matching columns wins, then the lowest priority number, then the oldest rule.
 * Longer ZIP prefixes count as more specific than shorter ones.
 */
export function pickRoute(
  sub: Pick<CleanSubmission, "type" | "solution" | "zip">,
  rules: RoutingRule[],
  fallback: { branch: string; assignee: string },
): Route {
  let best: { rule: RoutingRule; score: number } | null = null;

  for (const rule of rules) {
    let score = 0;
    if (rule.form_type) {
      if (rule.form_type !== sub.type) continue;
      score += 100;
    }
    if (rule.solution) {
      if (rule.solution !== sub.solution) continue;
      score += 100;
    }
    if (rule.zip_prefix) {
      if (!sub.zip || !sub.zip.startsWith(rule.zip_prefix)) continue;
      score += 100 + rule.zip_prefix.length;
    }
    if (
      !best ||
      score > best.score ||
      (score === best.score && rule.priority < best.rule.priority) ||
      (score === best.score && rule.priority === best.rule.priority && rule.id < best.rule.id)
    ) {
      best = { rule, score };
    }
  }

  if (!best) return { ...fallback, ruleId: null };
  return { branch: best.rule.branch, assignee: best.rule.assignee_email, ruleId: best.rule.id };
}

/** Milliseconds between two instants, counting only Monday–Friday (UTC). */
export function businessMsBetween(start: Date, end: Date): number {
  if (end <= start) return 0;
  const DAY = 86_400_000;
  let total = 0;
  let cursor = start.getTime();
  const stop = end.getTime();
  while (cursor < stop) {
    const dayStart = Math.floor(cursor / DAY) * DAY;
    const next = Math.min(dayStart + DAY, stop);
    const dow = new Date(dayStart).getUTCDay(); // 0 = Sunday, 6 = Saturday
    if (dow !== 0 && dow !== 6) total += next - cursor;
    cursor = next;
  }
  return total;
}
