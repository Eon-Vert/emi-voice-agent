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

test("groqSTT redoes a wrong-script auto-detect as Hindi, once", async () => {
  await import("./alias.mjs"); // groq.ts uses extensionless imports
  const { groqSTT } = await import("../src/lib/stt/groq.ts");
  const realFetch = globalThis.fetch, key = process.env.GROQ_API_KEY;
  const sent = [];
  const reply = { "": "ਹਾਂ ਜੀ", hi: "हाँ जी" }; // auto-detect answers in Punjabi script
  globalThis.fetch = async (_, { body }) => { const l = body.get("language") ?? ""; sent.push(l); return new Response(JSON.stringify({ text: reply[l] ?? "Yes." })); };
  process.env.GROQ_API_KEY = "test";
  try {
    const stt = groqSTT();
    assert.equal(await stt.transcribe(new Blob(["x"])), "हाँ जी");
    assert.deepEqual(sent, ["", "hi"]);
    reply[""] = "Yes, 4521.";
    sent.length = 0;
    assert.equal(await stt.transcribe(new Blob(["x"])), "Yes, 4521."); // Latin: no second call
    assert.deepEqual(sent, [""]);
  } finally { globalThis.fetch = realFetch; process.env.GROQ_API_KEY = key; if (key === undefined) delete process.env.GROQ_API_KEY; }
});
