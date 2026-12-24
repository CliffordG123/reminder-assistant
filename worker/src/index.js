import { sendDueReminders } from "./alerts.js";
import { fromBase64Url } from "./push.js";
import { isTimeZone, localTime, REPEAT_DAYS } from "./repeat.js";

// LESSON 1: a tiny backend.
//
// This is the "API (the door)" from your cheat sheet.
// It waits for a request, then sends back an answer.
// The language is JavaScript. It looks a lot like C#.
//
//   C#:          string name = "Sam";
//   JavaScript:  const name = "Sam";      <- no type needed


// ---- GAP 1 -------------------------------------------------
// Give your assistant a name. Type it between the quotes.
const assistantName = "Reminders";


// ---- GAP 2 -------------------------------------------------
// Is it time to send this reminder?
//
//   dueAt = the time the reminder should go off
//   now   = the time right this moment
//
// Both are plain numbers. A later time is a bigger number.
// Replace the word  false  with a comparison of now and dueAt.
// Hint: a reminder that is exactly on time should count as due.
export function isDue(dueAt, now) {
  return now >= dueAt;
}


// ---- No gaps below. Just read it. --------------------------

// The lock: is the secret code in this request the right one?
async function hasRightCode(request, env) {
  const given = request.headers.get("Authorization") ?? "";
  const hash = async (value) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const [a, b] = await Promise.all([hash(given), hash(`Bearer ${env.ACCESS_CODE}`)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

// Only real push services may receive alerts.
function isPushAddress(value, env) {
  if (typeof value !== "string" || value.length > 2000 || !URL.canParse(value)) return false;
  const url = new URL(value);
  if (env.TEST_PUSH_ORIGIN && url.origin === env.TEST_PUSH_ORIGIN) return true; // tests only
  return url.protocol === "https:" && url.port === "" && (
    url.hostname.endsWith(".push.apple.com") ||
    url.hostname === "fcm.googleapis.com" ||
    url.hostname === "updates.push.services.mozilla.com" ||
    url.hostname.endsWith(".notify.windows.com")
  );
}

function hasLength(value, length) {
  try {
    return typeof value === "string" && fromBase64Url(value).length === length;
  } catch {
    return false;
  }
}

// Check what was typed. Gives back an error message, or nothing if all is well.
function findProblem(title, dueAt) {
  if (title === "" || title.length > 200) return "Please type a reminder.";
  if (!Number.isSafeInteger(dueAt) || dueAt <= Date.now()) return "Please pick a time in the future.";
  if (dueAt > Date.now() + 10 * 365 * 24 * 60 * 60 * 1000) return "Please pick a time in the next 10 years.";
}

async function readReminder(request) {
  const body = await request.json().catch(() => null);
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const dueAt = body?.dueAt;
  const repeat = body?.repeat ?? null;
  let problem = findProblem(title, dueAt);
  if (!problem && repeat !== null && !(Object.hasOwn(REPEAT_DAYS, repeat) && isTimeZone(body.timeZone))) {
    problem = "That repeat won't work.";
  }
  if (problem) return { problem };
  const zone = repeat && body.timeZone;
  return { values: [title, dueAt, repeat, zone, zone && localTime(dueAt, zone)] };
}

async function answer(request, env) {
  const route = `${request.method} ${new URL(request.url).pathname}`;

  // Saying hi is the only thing that works without the code.
  if (route === "GET /hello") {
    return Response.json({ message: `Hi, I am ${assistantName}!` });
  }

  // If the secret code was never set up, stay locked.
  if (!env.ACCESS_CODE) return Response.json({ error: "The app is not set up yet." }, { status: 503 });
  // Too many tries in one minute? Make them wait, even if the code is right.
  const visitor = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (env.GUESS_LIMIT && !(await env.GUESS_LIMIT.limit({ key: visitor })).success) {
    return Response.json({ error: "Too many tries. Wait a minute, then try again." }, { status: 429 });
  }
  if (!(await hasRightCode(request, env))) {
    return Response.json({ error: "Wrong code." }, { status: 401 });
  }

  // Show saved reminders, soonest first. Finished ones go at the bottom, newest first.
  if (route === "GET /reminders") {
    const { results } = await env.DB.prepare(
      `SELECT id, title, due_at, sent_at, failed_at, done_at, repeat FROM reminders
       ORDER BY done_at IS NOT NULL, CASE WHEN done_at IS NULL THEN due_at ELSE -done_at END LIMIT 100`
    ).all();
    return Response.json(results);
  }

  // Save a new reminder.
  if (route === "POST /reminders") {
    const { values, problem } = await readReminder(request);
    if (problem) return Response.json({ error: problem }, { status: 400 });
    await env.DB.prepare("INSERT INTO reminders (title, due_at, repeat, time_zone, local_time) VALUES (?, ?, ?, ?, ?)")
      .bind(...values).run();
    return Response.json({ ok: true }, { status: 201 });
  }

  // Change or delete one reminder. The address ends with its number, like /reminders/3
  const one = route.match(/^(PUT|DELETE) \/reminders\/(\d{1,15})$/);
  if (one) {
    const id = Number(one[2]);
    let result;
    if (one[1] === "DELETE") {
      result = await env.DB.prepare("DELETE FROM reminders WHERE id = ?").bind(id).run();
    } else {
      const { values, problem } = await readReminder(request);
      if (problem) return Response.json({ error: problem }, { status: 400 });
      // A changed reminder starts fresh, so it will be sent at its new time.
      result = await env.DB.prepare(
        `UPDATE reminders SET title = ?, due_at = ?, repeat = ?, time_zone = ?, local_time = ?, sent_at = NULL, failed_at = NULL, done_at = NULL,
         attempts = 0, next_attempt_at = NULL, last_error = NULL WHERE id = ?`
      ).bind(...values, id).run();
    }
    if (result.meta.changes === 0) {
      return Response.json({ error: "That reminder is gone." }, { status: 404 });
    }
    return Response.json({ ok: true });
  }

  // Mark a one-time reminder as finished, like /reminders/3/done
  const done = route.match(/^POST \/reminders\/(\d{1,15})\/done$/);
  if (done) {
    const result = await env.DB.prepare("UPDATE reminders SET done_at = ? WHERE id = ? AND repeat IS NULL")
      .bind(Date.now(), Number(done[1])).run();
    if (result.meta.changes === 0) return Response.json({ error: "That reminder is gone." }, { status: 404 });
    return Response.json({ ok: true });
  }

  // The phone needs this public key before it can ask for alerts.
  if (route === "GET /push-key") {
    return Response.json({ key: env.VAPID_PUBLIC_KEY });
  }

  // Remember a phone that wants alerts.
  if (route === "POST /devices") {
    const body = await request.json().catch(() => null);
    const { p256dh, auth } = body?.keys ?? {};
    if (!isPushAddress(body?.endpoint, env) || !hasLength(p256dh, 65) || !hasLength(auth, 16)) {
      return Response.json({ error: "That phone can't be added." }, { status: 400 });
    }
    await env.DB.prepare(
      `INSERT INTO devices (endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth`
    ).bind(body.endpoint, p256dh, auth, Date.now()).run();
    return Response.json({ ok: true }, { status: 201 });
  }

  // Any other address: 404 means "not found".
  return Response.json({ error: "Not found" }, { status: 404 });
}

export default {
  // Cloudflare runs "fetch" every time someone visits the backend.
  async fetch(request, env = {}) {
    // Browsers ask first (OPTIONS) before our web page may talk to the backend.
    const response = request.method === "OPTIONS"
      ? new Response(null, { status: 204 })
      : await answer(request, env);
    response.headers.set("Cache-Control", "no-store");
    if (env.PAGE_ORIGIN) {
      response.headers.set("Access-Control-Allow-Origin", env.PAGE_ORIGIN);
      response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
      response.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE");
    }
    return response;
  },

  // Cloudflare runs "scheduled" once a minute.
  async scheduled(event, env) {
    await sendDueReminders(env, isDue, assistantName);
  },
};
