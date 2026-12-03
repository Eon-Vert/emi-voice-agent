import { Suspense } from "react";

type Props = { searchParams: Promise<{ error?: string }> };

async function ErrorMessage({ searchParams }: Props) {
  const { error } = await searchParams;
  if (!error) return null;
  const text = error === "locked" ? "Too many wrong attempts. Try again tomorrow (resets 1:30 pm IST)." : "Wrong admin password. Try again.";
  return <p role="alert" className="text-[13px] text-stop">{text}</p>;
}

// Second gate: the site password got you here; /admin also needs ADMIN_PASSWORD.
export default function AdminLoginPage({ searchParams }: Props) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form method="POST" action="/api/login" className="flex w-full max-w-sm flex-col gap-4">
        <p className="font-mono text-xs text-dust">Lumen Finance / collections lab</p>
        <h1 className="mb-4 font-serif text-5xl leading-none">Admin</h1>
        <input type="hidden" name="area" value="admin" />
        <label htmlFor="password" className="eyebrow">Admin password</label>
        <input id="password" name="password" type="password" required autoFocus className="field" />
        <Suspense fallback={null}><ErrorMessage searchParams={searchParams} /></Suspense>
        <button type="submit" className="mt-1 rounded-full bg-bone px-4 py-2.5 font-medium text-ink transition hover:bg-white">Enter</button>
      </form>
    </main>
  );
}
