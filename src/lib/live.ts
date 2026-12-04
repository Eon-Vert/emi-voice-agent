// Hybrid mode, server side: after code has verified identity, the rest of the call can run on Gemini Live (speech-to-speech).
// The browser never gets our API key: it gets a one-use token that expires in minutes and has the prompt locked in,
// so a visitor can't swap in their own instructions (checked 4 Dec: the client's systemInstruction is ignored).
import { buildSystemPrompt, currentLanguage } from "@/lib/agent";
import type { Borrower } from "@/lib/borrowers";
import type { ChatMessage } from "@/lib/llm";

export const LIVE_MODEL = process.env.LIVE_MODEL ?? "gemini-4-live";

// Same verified prompt as the cascaded agent, plus the call so far, so the live model carries on without greeting again.
export function livePrompt(b: Borrower, history: ChatMessage[]) {
  const borrower = { ...b, language: currentLanguage(history, b.language) };
  const sofar = history.map((m) => `${m.role === "user" ? "Customer" : "Agent"}: ${m.text}`).join("\n");
  return `${buildSystemPrompt(borrower, { verified: true })}
ABUSE: if the caller is abusive, warn once politely; if abusive again, say you are ending the call and say goodbye.
Keep each reply short: this is a phone call.
The call so far (identity is already confirmed by our system; do not greet or ask for digits again):
${sofar}
Continue the call from here. Wait for the customer to speak.`;
}

export async function mintLiveToken(systemPrompt: string): Promise<string> {
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  const res = await fetch("https://generativelanguage.googleapis.com/v1alpha/auth_tokens", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
    body: JSON.stringify({
      uses: 1, // one session
      expireTime: at(15 * 60_000), // a session can last up to 15 min
      newSessionExpireTime: at(60_000), // must connect within a minute
      bidiGenerateContentSetup: {
        model: `models/${LIVE_MODEL}`,
        generationConfig: { responseModalities: ["AUDIO"] },
        systemInstruction: { parts: [{ text: systemPrompt }] },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      },
    }),
  });
  if (!res.ok) throw new Error(`Gemini token error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).name;
}
