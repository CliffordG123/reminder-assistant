-- When you tapped Done (empty = not finished yet).
ALTER TABLE reminders ADD COLUMN done_at INTEGER;
