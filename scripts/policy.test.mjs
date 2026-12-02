import { test } from "node:test";
import assert from "node:assert/strict";
import { callPolicy } from "../src/lib/policy.ts";

const at = (ist) => new Date(`2026-12-02T${ist}:00+05:30`);
const ok = { callsToday: 0, callsThisWeek: 0, callbackAt: null };

test("calling hours 08:00–19:00 IST", () => {
  assert.deepEqual(callPolicy({ ...ok, now: at("08:00") }), []);
  assert.deepEqual(callPolicy({ ...ok, now: at("18:59") }), []);
  assert.match(callPolicy({ ...ok, now: at("07:59") })[0], /calling hours/);
  assert.match(callPolicy({ ...ok, now: at("19:00") })[0], /calling hours/);
});

test("attempt limits and requested callback time", () => {
  assert.match(callPolicy({ ...ok, now: at("10:00"), callsToday: 3 }).join(), /today/);
  assert.match(callPolicy({ ...ok, now: at("10:00"), callsThisWeek: 10 }).join(), /week/);
  assert.match(callPolicy({ ...ok, now: at("10:00"), callbackAt: at("17:00") }).join(), /asked to be called/);
  assert.deepEqual(callPolicy({ ...ok, now: at("18:00"), callbackAt: at("17:00") }), []); // time has passed
});
