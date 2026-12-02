import { borrowers } from "@/lib/borrowers";
import Chat from "./Chat";

export default function Home() {
  // Send the browser only what the tester needs, not the loan details.
  const options = borrowers.map(({ id, name, scenario, phoneLast4, language }) => ({ id, name, scenario, phoneLast4, language }));
  return <Chat borrowers={options} />;
}
