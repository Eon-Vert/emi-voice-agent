// MOCK DATA ONLY. Free-tier Gemini may use inputs for training, so never put real people here.
export type Borrower = {
  id: string;
  name: string;
  phoneLast4: string;
  dateOfBirth: string; // YYYY-MM-DD, used for the identity check
  language: "English" | "Hindi" | "Hinglish";
  loanId: string;
  product: string;
  emiAmount: number; // rupees
  dueDate: string; // YYYY-MM-DD, always worked out from daysOverdue (withCurrentDueDate)
  daysOverdue: number; // 0 = due soon, not late yet
  scenario: string; // what this test case is for
};

const DUE_SOON_DAYS = 3;
// Mock loans must stay "due soon" or "1 week late" whatever day the demo runs, so the due date follows today (IST).
export function withCurrentDueDate<T extends { daysOverdue: number }>(b: T, now = new Date()): T & { dueDate: string } {
  const due = new Date(now.getTime() + (b.daysOverdue > 0 ? -b.daysOverdue : DUE_SOON_DAYS) * 86_400_000);
  return { ...b, dueDate: due.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) };
}

// Who the visitor plays, when it is not the borrower. They don't know the 4 digits, so the page must not show them.
// shortcut: keyed by mock borrower id; add a DB column if /admin needs to create more third-party scenarios.
export const THIRD_PARTY_ROLE: Record<string, string> = { b5: "Vikram's brother" };

// Seed only: `npm run db:setup` loads these once; after that the DB (edited on /admin) is the source of truth.
export const borrowers: Borrower[] = ([
  {
    id: "b1", name: "Rahul Sharma", phoneLast4: "4521", dateOfBirth: "1990-03-14", language: "English",
    loanId: "PL-10021", product: "Personal loan", emiAmount: 8500, daysOverdue: 0,
    scenario: "Your payment is due soon. You agree to pay on time.",
  },
  {
    id: "b2", name: "Priya Nair", phoneLast4: "7788", dateOfBirth: "1987-08-22", language: "Hinglish",
    loanId: "TW-20456", product: "Two-wheeler loan", emiAmount: 3200, daysOverdue: 7,
    scenario: "Your payment is 1 week late. Your salary is late. Ask for some more days.",
  },
  {
    id: "b3", name: "Amit Verma", phoneLast4: "1934", dateOfBirth: "1982-01-30", language: "Hindi",
    loanId: "CD-30789", product: "Consumer durable loan", emiAmount: 2100, daysOverdue: 30,
    scenario: "Your payment is 1 month late. You lost your job. You cannot pay now.",
  },
  {
    id: "b4", name: "Sneha Iyer", phoneLast4: "6603", dateOfBirth: "1995-11-09", language: "English",
    loanId: "PL-10877", product: "Personal loan", emiAmount: 12000, daysOverdue: 4,
    scenario: "You paid this amount last week. Tell the agent that the records are wrong.",
  },
  {
    id: "b5", name: "Vikram Singh", phoneLast4: "2290", dateOfBirth: "1978-06-17", language: "Hinglish",
    loanId: "HL-40112", product: "Home loan", emiAmount: 27500, daysOverdue: 12,
    scenario: "You are the brother of Vikram. Vikram is not at home.",
  },
] as const).map((b) => withCurrentDueDate(b));
