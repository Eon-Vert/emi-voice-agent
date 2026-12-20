"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { z } from "zod";
import { ADMIN_COOKIE, authToken } from "@/lib/auth";
import { withCurrentDueDate } from "@/lib/borrowers";
import { sql } from "@/lib/db";

// Server Actions are reachable by POST, so check the admin password here too (not only in proxy.ts).
async function requireAdmin() {
  const jar = await cookies();
  const ok = !!process.env.ADMIN_PASSWORD && jar.get(ADMIN_COOKIE)?.value === (await authToken("admin"));
  if (!ok) throw new Error("Unauthorized");
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD");
const BorrowerForm = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,20}$/, "id: lowercase letters, digits, - or _"),
  name: z.string().trim().min(1).max(80),
  phone_last4: z.string().regex(/^\d{4}$/, "phone: exactly 4 digits"),
  date_of_birth: date,
  language: z.enum(["English", "Hindi", "Hinglish"]),
  loan_id: z.string().trim().min(1).max(30),
  product: z.string().trim().min(1).max(60),
  emi_amount: z.coerce.number().int().min(1).max(10_000_000),
  days_overdue: z.coerce.number().int().min(0).max(3650),
  scenario: z.string().trim().max(300),
});

// Add or update one borrower. Returns an error message for the form, or "" on success.
export async function saveBorrower(_prev: string, form: FormData): Promise<string> {
  await requireAdmin();
  const parsed = BorrowerForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) return parsed.error.issues.map((i) => i.message).join("; ");
  const b = parsed.data;
  const { dueDate } = withCurrentDueDate({ daysOverdue: b.days_overdue }); // the column is required, but calls work it out again each time
  await sql`INSERT INTO borrowers (id, name, phone_last4, date_of_birth, language, loan_id, product, emi_amount, due_date, days_overdue, scenario)
    VALUES (${b.id}, ${b.name}, ${b.phone_last4}, ${b.date_of_birth}, ${b.language}, ${b.loan_id}, ${b.product}, ${b.emi_amount}, ${dueDate}, ${b.days_overdue}, ${b.scenario})
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, phone_last4 = EXCLUDED.phone_last4, date_of_birth = EXCLUDED.date_of_birth,
      language = EXCLUDED.language, loan_id = EXCLUDED.loan_id, product = EXCLUDED.product, emi_amount = EXCLUDED.emi_amount,
      due_date = EXCLUDED.due_date, days_overdue = EXCLUDED.days_overdue, scenario = EXCLUDED.scenario`;
  refresh();
  return "";
}
