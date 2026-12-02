import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOutcome } from "../src/lib/outcome.ts";

test("parses fenced JSON and cleans fields", () => {
  const o = parseOutcome('```json\n{"outcome":"later_date","promised_date":"2026-12-10","promised_amount":3200.4,"callback_at":"2026-12-05T17:00:00+05:30","sentiment":"neutral","summary":" Will pay on 10 Dec. "}\n```');
  assert.deepEqual(o, { outcome: "later_date", promised_date: "2026-12-10", promised_amount: 3200, callback_at: "2026-12-05T17:00:00+05:30", sentiment: "neutral", summary: "Will pay on 10 Dec." });
});
test("bad date becomes null", () => {
  assert.equal(parseOutcome('{"outcome":"dispute","promised_date":"next week","promised_amount":null,"sentiment":"negative","summary":"x"}').promised_date, null);
  assert.equal(parseOutcome('{"outcome":"later_date","callback_at":"evening","sentiment":"neutral","summary":"x"}').callback_at, null); // vague time → null
});
test("rejects unknown outcome, bad sentiment, non-JSON", () => {
  assert.equal(parseOutcome('{"outcome":"paid","sentiment":"neutral","summary":"x"}'), null);
  assert.equal(parseOutcome('{"outcome":"dispute","sentiment":"angry","summary":"x"}'), null);
  assert.equal(parseOutcome("sorry"), null);
});
