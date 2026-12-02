// Creates the tables and loads the 5 mock borrowers. Re-runnable.
// Run: node --env-file=.env.local scripts/db-setup.ts
import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";
import { borrowers } from "../src/lib/borrowers.ts";

const sql = neon(process.env.DATABASE_URL!);
// shortcut: splits on ";" — fine while schema.sql has no functions or ";" inside strings.
for (const stmt of readFileSync("db/schema.sql", "utf8").split(";").map((s) => s.trim()).filter(Boolean)) {
  await sql.query(stmt);
}
for (const b of borrowers) {
  await sql`INSERT INTO borrowers VALUES (${b.id}, ${b.name}, ${b.phoneLast4}, ${b.dateOfBirth}, ${b.language},
    ${b.loanId}, ${b.product}, ${b.emiAmount}, ${b.dueDate}, ${b.daysOverdue}, ${b.scenario})
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, emi_amount = EXCLUDED.emi_amount,
    due_date = EXCLUDED.due_date, days_overdue = EXCLUDED.days_overdue, scenario = EXCLUDED.scenario`;
}
const tables = await sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`;
const [{ count }] = await sql`SELECT count(*) FROM borrowers`;
console.log("tables:", tables.map((t) => t.table_name).join(", "), "| borrowers:", count);
