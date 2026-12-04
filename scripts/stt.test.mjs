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

test("groqSTT redoes a wrong-language auto-detect as Hindi or English, once", async () => {
  await import("./alias.mjs"); // groq.ts uses extensionless imports
  const { groqSTT } = await import("../src/lib/stt/groq.ts");
  const realFetch = globalThis.fetch, key = process.env.GROQ_API_KEY;
  const sent = [];
  let auto = { text: "ਹਾਂ ਜੀ", language: "Punjabi" };
  const pinned = { hi: "हाँ जी", en: "Yes, speaking." };
  globalThis.fetch = async (_, { body }) => { const l = body.get("language") ?? ""; sent.push(l); return new Response(JSON.stringify(l ? { text: pinned[l] } : auto)); };
  process.env.GROQ_API_KEY = "test";
  const stt = groqSTT();
  const run = async () => { sent.length = 0; return stt.transcribe(new Blob(["x"])); };
  try {
    assert.equal(await run(), "हाँ जी"); // other script: redo as Hindi
    assert.deepEqual(sent, ["", "hi"]);
    auto = { text: "Sim, você está.", language: "Portuguese" }; // Latin letters, wrong language (live call): redo as English
    assert.equal(await run(), "Yes, speaking.");
    assert.deepEqual(sent, ["", "en"]);
    auto = { text: "Yes, 4521.", language: "English" };
    assert.equal(await run(), "Yes, 4521."); // expected language: no second call
    assert.deepEqual(sent, [""]);
  } finally { globalThis.fetch = realFetch; process.env.GROQ_API_KEY = key; if (key === undefined) delete process.env.GROQ_API_KEY; }
});
