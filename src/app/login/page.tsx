import { Suspense } from "react";

type Props = { searchParams: Promise<{ error?: string }> };

// Reading the URL is per-request, so it sits in Suspense; the rest of the page is static.
async function ErrorMessage({ searchParams }: Props) {
  const { error } = await searchParams;
  if (!error) return null;
  const text = error === "locked" ? "Too many wrong attempts. Try again tomorrow (resets 1:30 pm IST)." : "Wrong password. Try again.";
  return <p role="alert" className="text-sm text-red-600">{text}</p>;
}

export default function LoginPage({ searchParams }: Props) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form method="POST" action="/api/login" className="flex w-full max-w-xs flex-col gap-3">
        <h1 className="text-xl font-semibold">EMI Voice Agent</h1>
        <label htmlFor="password" className="text-sm">Password</label>
        <input id="password" name="password" type="password" required autoFocus className="rounded border px-3 py-2" />
        <Suspense fallback={null}><ErrorMessage searchParams={searchParams} /></Suspense>
        <button type="submit" className="rounded bg-black px-3 py-2 text-white">Enter</button>
        <a href="/privacy" className="text-xs underline">Privacy notice</a>
      </form>
    </main>
  );
}
