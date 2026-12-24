// Works out when a repeating reminder is due next.
// We keep the CLOCK time (like 08:00), so it stays 8:00 when daylight saving starts or ends.
const DAY = 24 * 60 * 60 * 1000;
export const REPEAT_DAYS = { daily: 1, weekly: 7 };

export function isTimeZone(value) {
  if (typeof value !== "string" || value === "" || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// What a clock on the wall shows in that time zone, written as if it were UTC.
function wallClock(time, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(time);
  const get = (type) => Number(parts.find((part) => part.type === type).value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
}

export function localTime(time, timeZone) {
  return new Date(wallClock(time, timeZone)).toISOString().slice(11, 16);
}

// Turn a wall clock time back into a real moment.
function toMoment(wall, timeZone) {
  const offset = (time) => wallClock(time, timeZone) - Math.floor(time / 1000) * 1000;
  const before = wall - offset(wall - DAY);
  const after = wall - offset(wall + DAY);
  if (wallClock(before, timeZone) === wall) return before;
  if (wallClock(after, timeZone) === wall) return after;
  return before; // That clock time is skipped today (spring forward), so use one hour later.
}

// The next time after "now". Missed days are skipped, so you never get a pile of old alerts.
export function nextDue({ due_at, repeat, time_zone, local_time }, now) {
  const [hour, minute] = local_time.split(":").map(Number);
  const day = Math.floor(wallClock(due_at, time_zone) / DAY) * DAY;
  const step = REPEAT_DAYS[repeat];
  const passed = Math.max(0, Math.floor((now - due_at) / (step * DAY)) - 1);
  for (let count = passed + 1; ; count++) {
    const next = toMoment(day + count * step * DAY + (hour * 60 + minute) * 60_000, time_zone);
    if (next > now) return next;
  }
}
