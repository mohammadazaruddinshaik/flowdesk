import { redirect } from "next/navigation";
import { AppError } from "@/domain/workflow";
import { context } from "@/server/auth";
import { signOut } from "./actions";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { actor } = await context(true).catch(error => {
    if (error instanceof AppError && error.code === "UNAUTHENTICATED") redirect("/sign-in");
    if (error instanceof AppError && error.code === "FORBIDDEN") redirect("/sign-in?error=1");
    throw error;
  });
  return (
    <main className="mx-auto grid max-w-lg gap-5 px-6 py-20 text-slate-950">
      <h1 className="text-2xl font-semibold">FlowDesk</h1>
      <p>Signed in as {actor.role}</p>
      <a target="_blank" rel="noopener" className="underline" href="/api/requests">Inspect requests API</a>
      <form action={signOut}><button className="rounded border px-4 py-2">Sign out</button></form>
    </main>
  );
}
