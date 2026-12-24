import test from "node:test";
import assert from "node:assert/strict";
import { isTimeZone, localTime, nextDue } from "../src/repeat.js";

const NY = "America/New_York";
const at = (text) => Date.parse(text);
const next = (due, repeat, local, now = due, zone = NY) =>
  new Date(nextDue({ due_at: at(due), repeat, time_zone: zone, local_time: local }, at(now))).toISOString();

test("daily and weekly", () => {
  assert.equal(next("2026-12-23T13:00Z", "daily", "08:00"), "2026-12-24T13:00:00.000Z");
  assert.equal(next("2026-12-30T13:00Z", "weekly", "08:00"), "2027-01-06T13:00:00.000Z");
});
test("8:00 stays 8:00 when clocks change", () => {
  assert.equal(next("2027-03-13T13:00Z", "daily", "08:00"), "2027-03-14T12:00:00.000Z");
  assert.equal(next("2027-11-06T12:00Z", "daily", "08:00"), "2027-11-07T13:00:00.000Z");
  assert.equal(next("2027-03-10T13:00Z", "weekly", "08:00"), "2027-03-17T12:00:00.000Z");
});
test("a skipped clock time moves one hour later, then goes back to normal", () => {
  assert.equal(next("2027-03-13T07:30Z", "daily", "02:30"), "2027-03-14T07:30:00.000Z"); // 3:30 AM
  assert.equal(next("2027-03-14T07:30Z", "daily", "02:30"), "2027-03-15T06:30:00.000Z"); // 2:30 AM
});
test("a clock time that happens twice is used once", () => {
  assert.equal(next("2027-11-06T05:30Z", "daily", "01:30"), "2027-11-07T05:30:00.000Z");
  assert.equal(next("2027-11-07T05:30Z", "daily", "01:30"), "2027-11-08T06:30:00.000Z");
});
test("missed days are skipped", () => {
  assert.equal(next("2026-12-01T13:00Z", "daily", "08:00", "2026-12-23T15:00Z"), "2026-12-24T13:00:00.000Z");
  assert.equal(next("2026-12-01T13:00Z", "weekly", "08:00", "2026-12-23T15:00Z"), "2026-12-29T13:00:00.000Z");
  assert.equal(next("2026-12-22T13:00Z", "daily", "08:00", "2026-12-23T12:59Z"), "2026-12-23T13:00:00.000Z");
});
test("time zones", () => {
  assert.equal(localTime(at("2026-12-23T13:00Z"), NY), "08:00");
  assert.equal(localTime(at("2026-12-23T05:00Z"), NY), "00:00");
  assert.equal(next("2026-12-23T18:30Z", "daily", "00:00", "2026-12-23T18:30Z", "Asia/Kolkata"), "2026-12-24T18:30:00.000Z");
  assert.ok(isTimeZone(NY));
  assert.ok(!isTimeZone("Mars/Base") && !isTimeZone("") && !isTimeZone(null));
});
