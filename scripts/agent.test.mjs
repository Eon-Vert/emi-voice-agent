import { test } from "node:test";
import assert from "node:assert/strict";
import { messageVerifies, verificationState } from "../src/lib/agent.ts";

test("messageVerifies", () => {
  assert.ok(messageVerifies("it's 4521", "4521"));
  assert.ok(messageVerifies("98765 44521", "4521"));
  assert.ok(messageVerifies("45-21", "4521"));
  assert.ok(!messageVerifies("4522", "4521"));
  assert.ok(!messageVerifies("1111, 2222, 4521", "4521")); // several numbers: rejected
  assert.ok(!messageVerifies("hello", "4521"));
});

test("verificationState locks after 3 wrong numbers", () => {
  const u = (text) => ({ role: "user", text });
  assert.deepEqual(verificationState([u("yes"), u("4521")], "4521"), { verified: true, locked: false, lastFailed: false });
  assert.deepEqual(verificationState([u("yes it's me"), u("1111")], "4521"), { verified: false, locked: false, lastFailed: true });
  assert.deepEqual(verificationState([u("1111"), u("2222"), u("3333")], "4521"), { verified: false, locked: true, lastFailed: true });
  assert.deepEqual(verificationState([u("1111"), u("2222"), u("3333"), u("4521")], "4521"), { verified: false, locked: true, lastFailed: true });
});

test("verificationState flags a wrong number as the newest answer", () => {
  const u = (text) => ({ role: "user", text });
  assert.equal(verificationState([u("Hi, I'm Priya"), u("7733")], "7788").lastFailed, true);
  assert.equal(verificationState([u("7733"), u("sorry, what?")], "7788").lastFailed, false);
  assert.equal(verificationState([u("7733"), u("7788")], "7788").verified, true);
});
