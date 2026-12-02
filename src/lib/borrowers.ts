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
  dueDate: string; // YYYY-MM-DD
  daysOverdue: number; // 0 = due soon, not late yet
  scenario: string; // what this test case is for
};

export const borrowers: Borrower[] = [
  {
    id: "b1", name: "Rahul Sharma", phoneLast4: "4521", dateOfBirth: "1990-03-14", language: "English",
    loanId: "PL-10021", product: "Personal loan", emiAmount: 8500, dueDate: "2026-12-05", daysOverdue: 0,
    scenario: "Reminder before due date; cooperative, will pay on time.",
  },
  {
    id: "b2", name: "Priya Nair", phoneLast4: "7788", dateOfBirth: "1987-08-22", language: "Hinglish",
    loanId: "TW-20456", product: "Two-wheeler loan", emiAmount: 3200, dueDate: "2026-11-25", daysOverdue: 7,
    scenario: "Slightly late; salary delayed, asks for a few more days (promise to pay).",
  },
  {
    id: "b3", name: "Amit Verma", phoneLast4: "1934", dateOfBirth: "1982-01-30", language: "Hindi",
    loanId: "CD-30789", product: "Consumer durable loan", emiAmount: 2100, dueDate: "2026-11-02", daysOverdue: 30,
    scenario: "30 days overdue; lost job, needs hardship options / restructuring.",
  },
  {
    id: "b4", name: "Sneha Iyer", phoneLast4: "6603", dateOfBirth: "1995-11-09", language: "English",
    loanId: "PL-10877", product: "Personal loan", emiAmount: 12000, dueDate: "2026-11-28", daysOverdue: 4,
    scenario: "Disputes the amount; says she already paid. Agent must not argue, should log a dispute.",
  },
  {
    id: "b5", name: "Vikram Singh", phoneLast4: "2290", dateOfBirth: "1978-06-17", language: "Hinglish",
    loanId: "HL-40112", product: "Home loan", emiAmount: 27500, dueDate: "2026-11-20", daysOverdue: 12,
    scenario: "Wrong person answers (family member). Agent must not reveal loan details before identity check.",
  },
];

export function findBorrower(id: string): Borrower | undefined {
  return borrowers.find((b) => b.id === id);
}
