-- Makes an empty table for reminders. Think of it as a blank spreadsheet with 4 columns.
CREATE TABLE reminders (
  id      INTEGER PRIMARY KEY,   -- a number for each reminder, filled in for us
  title   TEXT NOT NULL,         -- what to remember
  due_at  INTEGER NOT NULL,      -- when to send it (the same number isDue uses)
  sent_at INTEGER                -- when it was sent (empty = not sent yet)
);
