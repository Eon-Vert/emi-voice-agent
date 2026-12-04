import { test } from "node:test";
import assert from "node:assert/strict";
import { withFallback } from "../src/lib/llm/fallback.ts";

// Fake vendor: throws the queued errors in order, then answers.
function fake(name, errors) {
  const llm = { name, calls: 0, async reply() { llm.calls++; const e = errors.shift(); if (e) throw new Error(e); return `hi from ${name}`; } };
  return llm;
}

test("primary answers: backup never called", async () => {
  const a = fake("a", []), b = fake("b", []);
  const llm = withFallback([a, b], 0);
  assert.equal(await llm.reply("", []), "hi from a");
  assert.equal(llm.name, "a");
  assert.equal(b.calls, 0);
});

test("a 5xx blip is retried once on the same vendor", async () => {
  const a = fake("a", ["Gemini error 503: overloaded"]), b = fake("b", []);
  const llm = withFallback([a, b], 0);
  assert.equal(await llm.reply("", []), "hi from a");
  assert.equal(a.calls, 2);
  assert.equal(b.calls, 0);
});

// Names are unique per test: a 429 cools that vendor name down for the whole process.
test("a 429 limit goes straight to the backup, and name shows who answered", async () => {
  const a = fake("p", ["Gemini error 429: quota"]), b = fake("q", []);
  const llm = withFallback([a, b], 0);
  assert.equal(await llm.reply("", []), "hi from q");
  assert.equal(a.calls, 1);
  assert.equal(llm.name, "q");
});

test("after a 429 the limited vendor is skipped on the next turn", async () => {
  const a = fake("c", ["Groq LLM error 429: limit"]), b = fake("d", []);
  await withFallback([a, b], 0).reply("", []);
  const next = withFallback([a, b], 0); // a new request builds a new wrapper, as getLLM() does
  assert.equal(await next.reply("", []), "hi from d");
  assert.equal(a.calls, 1); // not called again during the cooldown
});

test("both down: the last error is thrown", async () => {
  const a = fake("e", ["Gemini error 500", "Gemini error 500"]), b = fake("f", ["Groq LLM error 429: limit"]);
  await assert.rejects(withFallback([a, b], 0).reply("", []), /Groq LLM error 429/);
});
