-- Repeating reminders. All three are empty for a one-time reminder.
ALTER TABLE reminders ADD COLUMN repeat TEXT;      -- 'daily' or 'weekly'
ALTER TABLE reminders ADD COLUMN time_zone TEXT;   -- like 'America/New_York'
ALTER TABLE reminders ADD COLUMN local_time TEXT;  -- the clock time you picked, like '08:00'
