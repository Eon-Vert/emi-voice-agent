import { test } from "node:test";
import assert from "node:assert/strict";
import { chunkText } from "../src/lib/tts/sarvam.ts";

test("chunkText splits sentences and joins very short ones", () => {
  assert.deepEqual(chunkText("Okay. Your EMI of Rs 8,500 is due on 5 December 2026. How would you like to pay?"),
    ["Okay. Your EMI of Rs 8,500 is due on 5 December 2026.", "How would you like to pay?"]);
  assert.deepEqual(chunkText("Thank you, Rahul. Your EMI is due on 5 December."), ["Thank you, Rahul.", "Your EMI is due on 5 December."]);
  assert.deepEqual(chunkText("आपका EMI बकाया है। क्या आप आज भुगतान करेंगे?", 10), ["आपका EMI बकाया है।", "क्या आप आज भुगतान करेंगे?"]);
  assert.deepEqual(chunkText("No full stop at the end"), ["No full stop at the end"]);
  assert.equal(chunkText("Rs 8,500 is due. Pay by UPI, the app or the SMS link. Thank you, Rahul.").join(" "),
    "Rs 8,500 is due. Pay by UPI, the app or the SMS link. Thank you, Rahul."); // no text lost
});
