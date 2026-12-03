// Small shared UI pieces (no hooks, so they work in server and client components).
import type { ReactNode } from "react";

// Status tag: a coloured dot and a plain label, not a filled pill.
const DOT: Record<string, string> = {
  green: "bg-go",
  red: "bg-stop",
  amber: "bg-amber",
  blue: "bg-sky-400",
  gray: "bg-dust",
};

export function Badge({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs text-stone">
      <span className={`h-1.5 w-1.5 rounded-full ${DOT[tone] ?? DOT.gray}`} />
      {children}
    </span>
  );
}

export function outcomeTone(o: string) {
  if (o === "promise_to_pay" || o === "later_date") return "green";
  if (o === "dispute" || o === "abusive_ended") return "red";
  if (o === "hardship_handoff" || o === "human_requested") return "amber";
  if (o === "third_party" || o === "wrong_number") return "blue";
  return "gray";
}

const LABELS: Record<string, string> = {
  promise_to_pay: "Promise to pay",
  later_date: "Later date",
  dispute: "Dispute",
  wrong_number: "Wrong number",
  third_party: "Third party",
  hardship_handoff: "Hardship handoff",
  human_requested: "Human requested",
  no_resolution: "No resolution",
  abusive_ended: "Ended: abuse",
  no_response: "No response",
};
export const label = (o: string) => LABELS[o] ?? o.replaceAll("_", " ");

export const btn = "inline-flex items-center justify-center gap-2 rounded-full bg-bone px-4 py-2 text-sm font-medium text-ink transition hover:bg-white disabled:opacity-40";
export const btnGhost = "inline-flex items-center justify-center gap-2 rounded-full border border-edge px-4 py-2 text-sm text-stone transition hover:border-stone hover:text-bone disabled:opacity-40";
