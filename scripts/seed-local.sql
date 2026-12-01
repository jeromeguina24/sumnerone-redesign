-- Example routing rules for LOCAL testing only. Real rules are added in the admin dashboard.
-- Run: npx wrangler d1 execute sumnerone-forms --local --file scripts/seed-local.sql
INSERT INTO routing_rules (form_type, solution, zip_prefix, branch, assignee_email, priority, created_at) VALUES
  ('service',  NULL,         NULL, 'Service desk',      'service@example.com',    10, datetime('now')),
  ('supplies', NULL,         NULL, 'Supplies desk',     'supplies@example.com',   10, datetime('now')),
  ('meter',    NULL,         NULL, 'Billing',           'billing@example.com',    10, datetime('now')),
  ('contact',  'technology', NULL, 'Technology team',   'it-sales@example.com',   50, datetime('now')),
  ('contact',  'mail',       NULL, 'Mailing team',      'mail-sales@example.com', 50, datetime('now')),
  ('contact',  NULL,         '63', 'Example branch 63xxx', 'branch-63@example.com',  50, datetime('now'));
