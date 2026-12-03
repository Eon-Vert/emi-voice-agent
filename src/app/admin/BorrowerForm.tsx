"use client";

import { useActionState } from "react";
import type { Borrower } from "@/lib/borrowers";
import { saveBorrower } from "./actions";

const input = "field text-[13px]";

// One editable row; with no borrower it is the "add new" form.
export default function BorrowerForm({ b }: { b?: Borrower }) {
  const [error, action, pending] = useActionState(saveBorrower, "");
  return (
    <form action={action} className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <label className="flex flex-col gap-1 text-[12px] text-dust">ID<input name="id" defaultValue={b?.id} readOnly={!!b} required className={input} /></label>
      <label className="flex flex-col gap-1 text-[12px] text-dust">Name<input name="name" defaultValue={b?.name} required className={input} /></label>
      <label className="flex flex-col gap-1 text-[12px] text-dust">Phone last 4<input name="phone_last4" defaultValue={b?.phoneLast4} required className={input} /></label>
      <label className="flex flex-col gap-1 text-[12px] text-dust">Date of birth<input name="date_of_birth" type="date" defaultValue={b?.dateOfBirth} required className={input} /></label>
      <label className="flex flex-col gap-1 text-[12px] text-dust">Language
        <select name="language" defaultValue={b?.language ?? "English"} className={input}>
          <option>English</option><option>Hindi</option><option>Hinglish</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-[12px] text-dust">Loan ID<input name="loan_id" defaultValue={b?.loanId} required className={input} /></label>
      <label className="flex flex-col gap-1 text-[12px] text-dust">Product<input name="product" defaultValue={b?.product} required className={input} /></label>
      <label className="flex flex-col gap-1 text-[12px] text-dust">EMI (₹)<input name="emi_amount" type="number" defaultValue={b?.emiAmount} required className={input} /></label>
      <label className="flex flex-col gap-1 text-[12px] text-dust">Due date<input name="due_date" type="date" defaultValue={b?.dueDate} required className={input} /></label>
      <label className="flex flex-col gap-1 text-[12px] text-dust">Days overdue<input name="days_overdue" type="number" defaultValue={b?.daysOverdue ?? 0} required className={input} /></label>
      <label className="col-span-2 flex flex-col gap-1 text-[12px] text-dust">Scenario<input name="scenario" defaultValue={b?.scenario} className={input} /></label>
      <div className="col-span-2 flex items-center gap-3 md:col-span-4">
        <button disabled={pending} className="rounded-full bg-bone px-4 py-1.5 text-[13px] font-medium text-ink transition hover:bg-white disabled:opacity-40">{b ? "Save" : "Add borrower"}</button>
        {error && <p role="alert" className="text-[13px] text-stop">{error}</p>}
      </div>
    </form>
  );
}
