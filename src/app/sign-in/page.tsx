import { runtime } from "@/server/auth";
import { labels } from "@/server/demo";
import { signIn } from "../actions";

export const dynamic = "force-dynamic";

export default async function SignIn({ searchParams }: PageProps<"/sign-in">) {
  const { mode } = await runtime(true);
  return (
    <main className="mx-auto max-w-md px-6 py-20 text-slate-900">
      <h1 className="text-2xl font-semibold">FlowDesk</h1>
      <h2 className="my-5">{mode === "demo" ? "Choose a local demo account" : "Sign in"}</h2>
      {(await searchParams).error && <p role="alert">Check your credentials and account access.</p>}
      <form action={signIn} className="grid gap-4 [&_button]:rounded-md [&_button]:bg-slate-900 [&_button]:p-3 [&_button]:text-white">
        {mode === "demo" ? labels.map(label => (
          <button key={label} name="account" value={label}>{label}</button>
        )) : (
          <>
            <label>Email<input className="block w-full rounded border p-2" name="email" type="email" autoComplete="email" required /></label>
            <label>Password<input className="block w-full rounded border p-2" name="password" type="password" autoComplete="current-password" required /></label>
            <button>Sign in</button>
          </>
        )}
      </form>
    </main>
  );
}
