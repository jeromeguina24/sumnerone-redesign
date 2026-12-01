-- Form submissions from the public site (contact, service, supplies, meter reads).
CREATE TABLE submissions (
  id            TEXT PRIMARY KEY,               -- random UUID
  created_at    TEXT NOT NULL,                  -- ISO 8601, UTC
  updated_at    TEXT NOT NULL,
  type          TEXT NOT NULL CHECK (type IN ('contact','service','supplies','meter')),
  status        TEXT NOT NULL DEFAULT 'new'
                CHECK (status IN ('new','contacted','in_progress','closed','spam')),
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  phone         TEXT,
  organization  TEXT NOT NULL,
  zip           TEXT,
  solution      TEXT,                           -- print | comms | mail | production | technology | inplant | unsure
  message       TEXT,
  details       TEXT NOT NULL DEFAULT '{}',     -- JSON: type-specific fields (equipment ID, meter counts, ...)
  context       TEXT NOT NULL DEFAULT '{}',     -- JSON: page, CTA clicked, Start Here answer
  branch        TEXT,
  assignee      TEXT,                           -- email of the person responsible
  escalated_at  TEXT,
  ip_hash       TEXT                            -- salted hash, used only for rate limiting
);
CREATE INDEX idx_submissions_created ON submissions (created_at DESC);
CREATE INDEX idx_submissions_status  ON submissions (status, created_at);
CREATE INDEX idx_submissions_ip      ON submissions (ip_hash, created_at);

-- Activity log per submission: staff notes plus automatic entries (status changes, routing, escalation).
CREATE TABLE notes (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id  TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  created_at     TEXT NOT NULL,
  author         TEXT NOT NULL,                 -- staff email, or 'system'
  body           TEXT NOT NULL
);
CREATE INDEX idx_notes_submission ON notes (submission_id, created_at);

-- Routing rules. Any column left NULL matches everything.
-- The most specific matching rule wins; ties go to the lower priority number.
CREATE TABLE routing_rules (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  form_type       TEXT,                         -- contact | service | supplies | meter
  solution        TEXT,
  zip_prefix      TEXT,                         -- e.g. '63' matches 63xxx
  branch          TEXT NOT NULL,
  assignee_email  TEXT NOT NULL,
  priority        INTEGER NOT NULL DEFAULT 100,
  created_at      TEXT NOT NULL
);
