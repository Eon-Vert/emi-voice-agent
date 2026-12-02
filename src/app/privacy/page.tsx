import Link from "next/link";

export const metadata = { title: "Privacy notice — EMI Voice Agent" };

const RETENTION_DAYS = 180; // keep in sync with scripts/retention.ts and Chat.tsx

// DPDP Act 2023 s.5 notice: what we collect, why, who processes it, how long we keep it, how to get it deleted.
// Public (no password) so anyone can read it before using the demo.
export default function PrivacyPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-3 p-4 text-sm">
      <h1 className="text-xl font-semibold">Privacy notice</h1>
      <p>This is a demo of an AI loan-reminder agent. All borrowers are fictional. <b>Please don&apos;t type or say real personal, bank or loan details.</b></p>
      <h2 className="font-semibold">What we collect</h2>
      <ul className="list-disc pl-5">
        <li>What you type or say in a test call (the transcript), with timestamps.</li>
        <li>The call outcome the AI extracts, and any rating or comment you leave.</li>
        <li>Your voice is sent for transcription and not stored by us; only the text is kept.</li>
      </ul>
      <h2 className="font-semibold">Why</h2>
      <p>To run the demo, and to evaluate and improve the agent. Nothing is used for marketing or sold.</p>
      <h2 className="font-semibold">Who processes it</h2>
      <p>Neon (database), Vercel (hosting), Google Gemini (AI replies), Groq (speech-to-text), Sarvam AI (optional Indian voice).
        These run on free tiers, which may allow the provider to use inputs to improve its products: another reason not to enter real data.</p>
      <h2 className="font-semibold">How long</h2>
      <p>Transcripts, outcomes and feedback are deleted after {RETENTION_DAYS} days (the 6-month period RBI sets for real call recordings).</p>
      <h2 className="font-semibold">Your rights</h2>
      <p>You can ask for your test calls to be deleted at any time by contacting the person who shared this demo with you.</p>
      <Link href="/" className="underline">Back to the demo</Link>
    </main>
  );
}
