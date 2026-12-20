import { Suspense } from "react";
import { listBorrowers } from "@/lib/db";
import { LENDER } from "@/lib/agent";
import { THIRD_PARTY_ROLE } from "@/lib/borrowers";
import Chat from "./Chat";

// Borrowers come from the DB (editable on /admin), so the list is read per request.
async function ChatWithBorrowers() {
  // Send the browser only what the tester needs, not the loan details.
  const options = (await listBorrowers()).map(({ id, name, scenario, phoneLast4, language }) => ({
    id, name, scenario, language,
    playAs: THIRD_PARTY_ROLE[id] ?? name,
    phoneLast4: id in THIRD_PARTY_ROLE ? null : phoneLast4, // a third party doesn't know the digits
  }));
  return <Chat borrowers={options} lender={LENDER} />;
}

export default function Home() {
  return (
    <Suspense fallback={<p className="p-4">Loading…</p>}>
      <ChatWithBorrowers />
    </Suspense>
  );
}
