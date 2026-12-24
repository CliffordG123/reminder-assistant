// The alarm clock. Cloudflare runs this once a minute.
import { sendPush } from "./push.js";
import { nextDue } from "./repeat.js";

const MINUTE = 60_000;
const MAX_ATTEMPTS = 10;

export async function sendDueReminders(env, isDue, assistantName) {
  const now = Date.now();
  // Small limits keep us inside Cloudflare's free plan. Leftovers go out next minute.
  const { results: devices } = await env.DB.prepare(
    "SELECT id, endpoint, p256dh, auth FROM devices ORDER BY created_at DESC LIMIT 3"
  ).all();
  if (devices.length === 0) return; // No phone yet, so reminders keep waiting.

  const { results: waiting } = await env.DB.prepare(
    `SELECT id, title, due_at, attempts, repeat, time_zone, local_time FROM reminders
     WHERE sent_at IS NULL AND failed_at IS NULL AND done_at IS NULL AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
     ORDER BY due_at LIMIT 5`
  ).bind(now).all();

  const notes = new Map();
  for (const reminder of waiting) {
    if (!isDue(reminder.due_at, now)) continue; // <- your rule from Lesson 1

    // Claim it first, so two runs can't both send it. If we crash, it is retried later.
    const wait = Math.min(2 ** (reminder.attempts + 1), 60) * MINUTE;
    const claim = await env.DB.prepare(
      "UPDATE reminders SET attempts = attempts + 1, next_attempt_at = ? WHERE id = ? AND attempts = ? AND due_at = ? AND sent_at IS NULL"
    ).bind(now + wait, reminder.id, reminder.attempts, reminder.due_at).run();
    if (claim.meta.changes !== 1) continue;

    const message = JSON.stringify({ id: `${reminder.id}-${reminder.due_at}`, title: assistantName, body: reminder.title });
    let sent = false;
    let problem = "no working phone";
    for (const device of [...devices]) {
      try {
        const status = await sendPush(device, message, env, notes);
        if (status >= 200 && status < 300) {
          sent = true;
        } else {
          problem = `push service said ${status}`;
          if (status === 404 || status === 410) { // This phone turned alerts off.
            await env.DB.prepare("DELETE FROM devices WHERE id = ?").bind(device.id).run();
            devices.splice(devices.indexOf(device), 1);
          }
        }
      } catch (error) {
        problem = `could not send (${error.name})`;
      }
    }

    // "attempts" and "due_at" must still match. If you edited it meanwhile, leave your edit alone.
    const same = [reminder.id, reminder.attempts + 1, reminder.due_at];
    if (!sent) console.warn(`Reminder ${reminder.id}: ${problem}`); // Never log the reminder's words.
    const giveUp = !sent && reminder.attempts + 1 >= MAX_ATTEMPTS;
    if (reminder.repeat && (sent || giveUp)) {
      // Repeating: move it to its next time.
      await env.DB.prepare(
        `UPDATE reminders SET due_at = ?, attempts = 0, next_attempt_at = NULL, last_error = ?
         WHERE id = ? AND attempts = ? AND due_at = ?`
      ).bind(nextDue(reminder, Date.now()), sent ? null : problem, ...same).run();
    } else if (sent) {
      await env.DB.prepare("UPDATE reminders SET sent_at = ?, last_error = NULL WHERE id = ? AND attempts = ? AND due_at = ?")
        .bind(Date.now(), ...same).run();
    } else {
      await env.DB.prepare("UPDATE reminders SET last_error = ?, failed_at = ? WHERE id = ? AND attempts = ? AND due_at = ?")
        .bind(problem, giveUp ? Date.now() : null, ...same).run();
    }
  }
}
