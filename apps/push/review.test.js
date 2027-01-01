import test from "node:test";
import assert from "node:assert/strict";
import { change, nextFriday, reviewText } from "./review.js";

test("Friday 09:00 follows daylight saving and fractional offsets", () => {
  for (const [now, zone, expected] of [
    ["2026-03-27T08:00Z", "Europe/Berlin", "2026-04-03T07:00Z"],
    ["2026-10-23T08:00Z", "Europe/Berlin", "2026-10-30T08:00Z"],
    ["2026-10-29T23:59Z", "Asia/Kathmandu", "2026-10-30T03:15Z"],
    ["2026-10-30T07:59Z", "Europe/Berlin", "2026-10-30T08:00Z"],
  ])
    assert.equal(nextFriday(Date.parse(now), zone), Date.parse(expected));
});
test("verify, sync, reject unauthorized edits and unsubscribe", async (t) => {
  let row, alarm, code;
  const store = {
    get: () => row,
    put: (_, v) => (row = v),
    setAlarm: (v) => (alarm = v),
    deleteAlarm: () => (alarm = null),
    deleteAll: () => (row = null),
  };
  t.mock.method(globalThis, "fetch", async (_, options) => {
    code = JSON.parse(options.body).text.slice(-6);
    return new Response();
  });
  const start = {
    language: "en",
    email: "sample@example.org",
    token: crypto.randomUUID(),
    id: "a".repeat(64),
    action: "start",
  };
  const run = (data) => change(store, {}, data);
  assert.equal(await run(start), 202);
  assert.equal(await run(start), 429);
  const sync = { ...start, zone: "Europe/Berlin", counts: [1, 2, 3, 4, 5], action: "sync" };
  assert.equal(await run(sync), 403);
  assert.equal(await run({ ...sync, action: "confirm", code: "wrong" }), 403);
  assert.equal(await run({ ...start, action: "confirm", code }), 200);
  assert.equal(row.counts, undefined);
  assert.equal(await run(sync), 200);
  const due = alarm;
  assert.equal(await run({ ...sync, counts: [-1] }), 400);
  assert.equal(await run({ ...sync, token: crypto.randomUUID() }), 403);
  assert.equal(await run({ ...sync, counts: [2, 2, 3, 4, 5] }), 200);
  assert.equal(alarm, due);
  assert.match(reviewText(row, "https://example.org").text, /Remaining  16/);
  await run({ ...start, action: "stop", token: row.stop.split(".")[1] });
  assert.equal(row, null);
  assert.equal(alarm, null);
});
