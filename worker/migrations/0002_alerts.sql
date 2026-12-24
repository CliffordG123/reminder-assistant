-- Columns that help Max retry if an alert does not go through.
ALTER TABLE reminders ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reminders ADD COLUMN next_attempt_at INTEGER;
ALTER TABLE reminders ADD COLUMN failed_at INTEGER;
ALTER TABLE reminders ADD COLUMN last_error TEXT;
CREATE INDEX reminders_waiting ON reminders (due_at) WHERE sent_at IS NULL AND failed_at IS NULL;

-- The phones that asked for alerts. "endpoint" is the phone's private mailbox address.
CREATE TABLE devices (
  id         INTEGER PRIMARY KEY,
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
