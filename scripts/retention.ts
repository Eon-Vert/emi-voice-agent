// DPDP: erase personal data once its purpose ends. Deletes conversations older than N days;
// their turns, outcomes, callback tasks and feedback go with them (ON DELETE CASCADE).
// Dry run by default (only counts). Run:
//   npm run db:retention              → how many would be deleted (180 days)
//   npm run db:retention -- 180 --delete
import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);
const days = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 180);
const doDelete = process.argv.includes("--delete");

const [{ count }] = await sql`SELECT count(*)::int AS count FROM conversations WHERE started_at < now() - make_interval(days => ${days})`;
if (!doDelete) {
  console.log(`${count} conversations older than ${days} days would be deleted. Add --delete to delete them.`);
} else {
  const deleted = await sql`DELETE FROM conversations WHERE started_at < now() - make_interval(days => ${days}) RETURNING id`;
  console.log(`Deleted ${deleted.length} conversations older than ${days} days (with their turns, outcomes, callbacks, feedback).`);
}
