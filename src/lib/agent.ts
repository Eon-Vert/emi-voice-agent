// Only `import type` here, so `npm test` can load this file directly with Node.
import type { Borrower } from "./borrowers";
import type { ChatMessage } from "./llm/types";

export const MAX_VERIFY_ATTEMPTS = 3;
export const LENDER = "Lumen Finance"; // fictional lender
export const AGENT_NAME = "Lebron James";

// Identity is checked by CODE, not by the AI: loan details only enter the prompt after this returns true.
// A message counts only if it has exactly one 4+ digit number (blocks "1111 2222 3333 ..." guessing),
// and that number ends with the phone's last 4 ("4521" or the full "98765 44521" both pass).
export function messageVerifies(text: string, phoneLast4: string): boolean {
  const numbers = spokenToDigits(text).replace(/(\d)[\s-]+(?=\d)/g, "$1").match(/\d{4,}/g) ?? [];
  return numbers.length === 1 && numbers[0].length <= 12 && numbers[0].endsWith(phoneLast4);
}

// Spoken digits → numerals, since STT often writes "saat saat aath aath" / "सात सात आठ आठ" / "seven seven".
// साथ ("with") is Whisper's usual spelling of सात (seven). Runs of digit words join into one number.
const DIGIT_WORDS: Record<string, string> = {
  zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
  shunya: "0", ek: "1", do: "2", teen: "3", char: "4", chaar: "4", panch: "5", paanch: "5", che: "6", chhe: "6", chah: "6",
  saat: "7", aath: "8", nau: "9",
  शून्य: "0", जीरो: "0", ज़ीरो: "0", एक: "1", दो: "2", तीन: "3", चार: "4", पांच: "5", पाँच: "5", छह: "6", छः: "6", छे: "6",
  सात: "7", साथ: "7", आठ: "8", नौ: "9", नो: "9",
};
const WORD = `(?:${Object.keys(DIGIT_WORDS).join("|")})`;
const RUN = new RegExp(`(?<![\\p{L}\\p{M}])${WORD}(?:[\\s,.-]+${WORD})*(?![\\p{L}\\p{M}])`, "giu");
export function spokenToDigits(text: string): string {
  return text
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)) // Devanagari numerals
    .replace(RUN, (run) => run.split(/[\s,.-]+/).map((w) => DIGIT_WORDS[w.toLowerCase()]).join(""));
}

export function verificationState(history: ChatMessage[], phoneLast4: string) {
  let failed = 0;
  let lastFailed = false; // was the newest user message a wrong number?
  for (const m of history) {
    if (m.role !== "user") continue;
    if (failed >= MAX_VERIFY_ATTEMPTS) break; // locked: later answers don't count
    if (messageVerifies(m.text, phoneLast4)) return { verified: true, locked: false, lastFailed: false };
    lastFailed = /\d{4,}/.test(spokenToDigits(m.text).replace(/[\s-]/g, "")); // only number attempts count as failures
    if (lastFailed) failed++;
  }
  return { verified: false, locked: failed >= MAX_VERIFY_ATTEMPTS, lastFailed };
}

const RULES = `
Style: you are on a phone call. Short replies (1-3 sentences), warm, respectful, never threatening, no legal threats,
no shaming, never contact or discuss the debt with anyone other than the customer. Follow RBI fair-practice norms.
Reply in plain text only (no markdown, no lists). Never invent facts, amounts or dates you were not given.`;

// Fixed text, no AI call: after too many wrong answers nothing should be left to the model's judgement.
export const LOCKED_REPLY = `Sorry, I can't verify your identity, so I can't continue this call. Please contact ${LENDER} customer care. Thank you, goodbye.`;

// Fixed text, no AI call: the model once answered a wrong number with "Thank you for confirming".
export const WRONG_DIGITS_REPLY =
  "Sorry, those digits don't match our records. Could you please say the last 4 digits of your registered mobile number again, one digit at a time?";

// Fixed opening, no AI call: AI disclosure + lender + recording notice must be said word for word (COMPLIANCE.md).
export function openingLine(b: Borrower): string {
  if (b.language === "Hindi")
    return `नमस्ते, मैं लेब्रॉन जेम्स हूँ, ${LENDER} की ओर से एक AI असिस्टेंट। यह कॉल रिकॉर्ड की जा रही है। क्या मेरी बात ${b.name} जी से हो रही है?`;
  if (b.language === "Hinglish")
    return `Namaste, main ${AGENT_NAME} hoon, ${LENDER} ki taraf se ek AI assistant. Yeh call record ki ja rahi hai. Kya meri baat ${b.name} ji se ho rahi hai?`;
  return `Hello, this is ${AGENT_NAME}, an AI assistant calling on behalf of ${LENDER}. This call is being recorded. Am I speaking with ${b.name}?`;
}

// Before identity is verified, a reply must not hint at a debt (RBI: no disclosure to third parties).
// Checked by CODE on every unverified reply, because the prompt alone once let "aapke account ke silsile mein" through.
const LOAN_WORDS =
  /\bEMIs?\b|\b(loans?|accounts?|dues?|overdue|payments?|pay|paid|amount|rupees?|rs\.?|outstanding|balance|instal+ments?|kisht|qist|bakaya|baaki|udhaar|rakam|bhugtan|khata|khate)\b|₹|\d{3,}|लोन|ईएमआई|खाता|खाते|अकाउंट|बकाया|किश्त|क़िस्त|किस्त|भुगतान|रकम|रक़म|रुपये|रुपए|उधार/i;
export function leaksLoanInfo(text: string): boolean {
  return LOAN_WORDS.test(text);
}

// Fixed safe reply used when the AI's unverified reply would have leaked.
export function identityQuestion(b: Borrower): string {
  if (b.language === "Hindi") return "सुरक्षा के लिए, कृपया अपने रजिस्टर्ड मोबाइल नंबर के आखिरी 4 अंक बताइए।";
  if (b.language === "Hinglish") return "Security ke liye, please apne registered mobile number ke last 4 digits bataiye.";
  return "For security, could you please tell me the last 4 digits of your registered mobile number?";
}

export function buildSystemPrompt(b: Borrower, state: { verified: boolean }): string {
  const intro = `You are ${AGENT_NAME}, a polite customer-care calling agent for ${LENDER}. You are calling ${b.name}.
Start in ${b.language}; if the customer switches language, switch with them.`;

  if (!state.verified) {
    // Deliberately no loan details here: the AI can't leak what it doesn't know.
    return `${intro}
You do NOT yet know anything about this customer's account. Your only goals right now:
1. Confirm you are speaking with ${b.name}.
2. Ask them to confirm the last 4 digits of their registered mobile number, for security.
Never say why you are calling: no loans, EMIs, accounts, payments, amounts or dues. If asked, say you can explain once identity is confirmed.
If the person says they are not ${b.name}, do not say why you are calling (not even "account"); ask when would be a good time to reach ${b.name} and STOP: wait for their answer. Only after they answer (or refuse), thank them and say goodbye. Never ask a question and say goodbye in the same reply.
If the digits they give are wrong, say they don't match and ask them to try again. Never tell them the correct digits.${RULES}`;
  }

  const status =
    b.daysOverdue > 0
      ? `The EMI is ${b.daysOverdue} days overdue.`
      : `The EMI is not yet due; this is a friendly reminder.`;
  return `${intro}
The customer's identity is VERIFIED. Account details:
- Product: ${b.product}, loan ID ${b.loanId}
- EMI amount: Rs ${b.emiAmount}, due date ${b.dueDate}. ${status}
Your goal: remind them of the EMI and get a clear outcome, one of:
- PAID: they say they already paid -> thank them; if they dispute the amount or say it's already paid but our records disagree,
  do not argue, say you'll raise a dispute ticket and the team will verify within 3 working days.
- PROMISE TO PAY: get a specific date (and amount if partial). Repeat it back to confirm.
- HARDSHIP: job loss, illness, etc. -> be empathetic, say a specialist from the restructuring team will call back within 48 hours; ask for a good time.
- CALLBACK: they are busy -> ask for a convenient time.
Payment options you may mention: the ${LENDER} app, UPI, or a payment link by SMS. Never ask for card numbers, OTPs, PINs or passwords.
When the outcome is clear, summarise it in one sentence and close the call politely.${RULES}`;
}
