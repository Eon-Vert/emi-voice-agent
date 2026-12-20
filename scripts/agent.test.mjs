import { test } from "node:test";
import assert from "node:assert/strict";
import { currentLanguage, detectLanguage, leaksLoanInfo, messageVerifies, openingLine, verificationState } from "../src/lib/agent.ts";

test("messageVerifies", () => {
  assert.ok(messageVerifies("it's 4521", "4521"));
  assert.ok(messageVerifies("98765 44521", "4521"));
  assert.ok(messageVerifies("45-21", "4521"));
  assert.ok(!messageVerifies("4522", "4521"));
  assert.ok(!messageVerifies("1111, 2222, 4521", "4521")); // several numbers: rejected
  // S15: asked for 4 digits, given 12 that happen to end right: rejected and counted as a wrong attempt.
  assert.ok(!messageVerifies("1111 2222 4521", "4521"));
  assert.equal(verificationState([{ role: "user", text: "1111 2222 4521" }], "4521").lastFailed, true);
  assert.ok(messageVerifies("+91 98765 44521", "4521"));
  assert.ok(messageVerifies("098765 44521", "4521"));
  assert.ok(!messageVerifies("12345 4521", "4521")); // 9 digits: not a mobile number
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

test("detects the caller's language and mix", () => {
  assert.equal(detectLanguage("I will pay on Friday"), "English");
  assert.equal(detectLanguage("haan main Friday ko pay kar dunga"), "Hinglish");
  assert.equal(detectLanguage("Abhi paise nahi hain, next week"), "Hinglish");
  assert.equal(detectLanguage("मैं शुक्रवार को पैसे दे दूँगा"), "Hindi");
  assert.equal(detectLanguage("मैं Friday को pay करूँगा"), "Hindi"); // Devanagari-dominant (Whisper's usual output)
  assert.equal(detectLanguage("4521"), null);
  assert.equal(detectLanguage("ok"), null);
});

test("current language follows the caller mid-call, else the profile", () => {
  const u = (text) => ({ role: "user", text });
  assert.equal(currentLanguage([], "Hindi"), "Hindi");
  assert.equal(currentLanguage([u("yes this is Rahul"), u("4521")], "Hindi"), "English"); // digits keep the last language
  assert.equal(currentLanguage([u("yes this is Rahul"), u("acha, kitna dena hai?")], "English"), "Hinglish");
  assert.equal(currentLanguage([u("haan ji"), u("Sorry, can we speak in English please")], "Hinglish"), "English");
});

test("calendar gives today plus the allowed days, in IST", async () => {
  const { calendar, MAX_DELAY_DAYS } = await import("../src/lib/agent.ts");
  const c = calendar(new Date("2026-12-03T20:00:00Z")); // 1:30 am on 4 Dec in IST
  assert.equal(c.split("; ").length, MAX_DELAY_DAYS + 1);
  assert.match(c, /^today: Fri, 4 Dec, 2026/);
  assert.match(c, /\+7: Fri, 11 Dec, 2026$/);
});

test("conduct: Hinglish 'fir' is fine, FIR threat is not; Hindi insults are abuse", async () => {
  const { breaksConduct, isAbusive } = await import("../src/lib/conduct.ts");
  assert.equal(breaksConduct("Theek hai, fir 10 tareekh ko pay kar dijiye."), false);
  assert.equal(breaksConduct("We will file an FIR."), true);
  assert.equal(isAbusive("tum bewakoof ho"), true);
  assert.equal(isAbusive("नालायक"), true);
});

test("thousands commas from STT still count as one number", () => {
  assert.ok(messageVerifies("4,521", "4521"));
  const u = (text) => ({ role: "user", text });
  // S14: Whisper wrote the third guess "3333" as "3,333", so the lock never fired.
  assert.equal(verificationState([u("Yes."), u("1111"), u("2222"), u("3,333")], "4521").locked, true);
  assert.ok(!messageVerifies("1111, 2222, 4521", "4521")); // comma + space still separates guesses
  // An amount inside a sentence is not a digits attempt, and doesn't block a real one.
  assert.equal(verificationState([u("I already paid 8,500 last week")], "4521").lastFailed, false);
  assert.ok(messageVerifies("I paid 8,500, my number ends 4521", "4521"));
});

test("digits said one at a time count", () => {
  const u = (text) => ({ role: "user", text });
  for (const t of ["4, 5, 2, 1", "4, 5, 2, 1.", "4. 5. 2. 1.", "It's 4, 5, 2, 1", "चार, 5, दो, 1", "9, 8, 7, 6, 5, 4, 4, 5, 2, 1", "I paid 8,500, my digits are 4, 5, 2, 1"])
    assert.ok(messageVerifies(t, "4521"), t);
  // Wrong or extra digits are rejected AND counted, so guessing this way still locks the call.
  for (const t of ["4, 5, 2, 2", "1, 1, 1, 1, 4, 5, 2, 1"]) {
    assert.ok(!messageVerifies(t, "4521"), t);
    assert.equal(verificationState([u(t)], "4521").lastFailed, true, t);
  }
  assert.equal(verificationState([u("1, 1, 1, 1"), u("2, 2, 2, 2"), u("3, 3, 3, 3"), u("4, 5, 2, 1")], "4521").locked, true);
  assert.equal(verificationState([u("I can pay on the 2, 3 or 4")], "4521").lastFailed, false);
});

test("prompt gives the due date with its weekday", async () => {
  const { buildSystemPrompt } = await import("../src/lib/agent.ts");
  const b = { id: "t", name: "Test", language: "English", phoneLast4: "4521", loanId: "X", product: "Personal loan", emiAmount: 100, dueDate: "2026-12-05", daysOverdue: 0 };
  assert.match(buildSystemPrompt(b, { verified: true }), /due date Sat, 5 Dec, 2026/);
});

test("saysGoodbye: closings count, questions and greetings don't", async () => {
  const { saysGoodbye } = await import("../src/lib/agent.ts");
  for (const t of ["Thank you, and have a great day!", "Dhanyavaad, alvida.", "aapka din shubh rahe!", "धन्यवाद, आपका दिन शुभ रहे!", "You're welcome. Take care.", "धन्यवाद, नमस्ते!"]) assert.ok(saysGoodbye(t), t);
  for (const t of ["Namaste Vikram ji, aap kaise hain.", "Have a great day! Is Friday fine?", "Your EMI of Rs 8,500 is due tomorrow.", "Please take care of your health first."]) assert.ok(!saysGoodbye(t), t);
});

test("mock due dates follow today in IST", async () => {
  const { borrowers, withCurrentDueDate } = await import("../src/lib/borrowers.ts");
  const now = new Date("2026-12-31T20:00:00Z"); // already 1 Jan in India
  assert.equal(withCurrentDueDate({ daysOverdue: 0 }, now).dueDate, "2027-01-04");
  assert.equal(withCurrentDueDate({ daysOverdue: 7 }, now).dueDate, "2026-12-25");
  assert.ok(borrowers.every((b) => /^\d{4}-\d{2}-\d{2}$/.test(b.dueDate)));
});
