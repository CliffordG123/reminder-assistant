-- LESSON 2: save your first reminder.
-- Type a reminder between the two ' marks on the line that starts with VALUES.
-- (Please don't use an apostrophe, like in don't. It confuses SQL.)

INSERT INTO reminders (title, due_at)
VALUES ('', unixepoch('now', '+1 hour') * 1000);
