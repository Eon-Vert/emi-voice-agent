import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanTranscript, isPromptEcho } from "../src/lib/stt/echo.ts";

test("isPromptEcho drops Whisper's hallucinated hint, keeps real speech", () => {
  assert.ok(isPromptEcho(" EMI, NACH, auto-debit, lakh, rupees, loan, Lumen Finance."));
  assert.ok(isPromptEcho("EMI, NACH, EMI, NACH, EMI"));
  assert.ok(isPromptEcho("EMI, NACH, AUSSENHOS.")); // seen live: 2 of 3 words from the hint
  assert.ok(!isPromptEcho("Yes, this is Priya. The last four digits are 7788."));
  assert.ok(!isPromptEcho("Mera EMI kal bharunga"));
  assert.ok(!isPromptEcho(""));
});

test("cleanTranscript blanks punctuation-only noise, keeps Hindi", () => {
  assert.equal(cleanTranscript(" . "), "");
  assert.equal(cleanTranscript("Thank you."), ""); // seen live on a silent clip
  assert.equal(cleanTranscript("Thank you, I will pay tomorrow."), "Thank you, I will pay tomorrow.");
  assert.equal(cleanTranscript("EMI, NACH."), "");
  assert.equal(cleanTranscript(" हाँ, मैं प्रिया हूँ "), "हाँ, मैं प्रिया हूँ");
});
