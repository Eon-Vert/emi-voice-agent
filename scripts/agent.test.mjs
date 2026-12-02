import { test } from "node:test";
import assert from "node:assert/strict";
import { leaksLoanInfo, messageVerifies, openingLine, verificationState } from "../src/lib/agent.ts";

test("messageVerifies", () => {
  assert.ok(messageVerifies("it's 4521", "4521"));
  assert.ok(messageVerifies("98765 44521", "4521"));
  assert.ok(messageVerifies("45-21", "4521"));
  assert.ok(!messageVerifies("4522", "4521"));
  assert.ok(!messageVerifies("1111, 2222, 4521", "4521")); // several numbers: rejected
  assert.ok(!messageVerifies("hello", "4521"));
});

test("spoken digits in Hindi and English count", () => {
  assert.ok(messageVerifies("साथ साथ, आठ आठ", "7788")); // Whisper's real output for "saat saat aath aath"
  assert.ok(messageVerifies("सात सात आठ आठ", "7788"));
  assert.ok(messageVerifies("Seven seven eight eight", "7788"));
  assert.ok(messageVerifies("haan, saat saat aath aath", "7788"));
  assert.ok(messageVerifies("७७८८", "7788"));
  assert.ok(!messageVerifies("सात सात आठ नौ", "7788"));
  assert.ok(!messageVerifies("main aapke saath hoon", "7788")); // "saath" (with) is not a digit
  assert.deepEqual(verificationState([{ role: "user", text: "एक दो तीन चार" }], "7788"), { verified: false, locked: false, lastFailed: true });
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

test("unverified replies can't hint at a loan", () => {
  for (const t of ["Main aapke account ke silsile mein call kar rahi hoon", "about your EMI", "your loan", "Rs 4,500 is due",
    "आपके लोन के बारे में", "payment pending hai", "₹500"])
    assert.ok(leaksLoanInfo(t), t);
  for (const t of ["Hi, I'm Lebron James. Am I speaking with Rahul Sharma?", "Kya aap Priya Nair ji hain?", "Please tell me the last 4 digits.",
    "When would be a good time to reach Rahul?"])
    assert.ok(!leaksLoanInfo(t), t);
});

test("opening line discloses AI, lender and recording, and no loan words", () => {
  for (const language of ["English", "Hindi", "Hinglish"]) {
    const line = openingLine({ name: "Rahul Sharma", language });
    assert.match(line, /AI/);
    assert.match(line, /Lumen Finance/);
    assert.match(line, /record|रिकॉर्ड/);
    assert.ok(!leaksLoanInfo(line), line);
  }
});
