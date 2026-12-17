import { ArrowRight, ChevronRight, FilePenLine, ListChecks, ShieldCheck } from "lucide-react";
import { Brand } from "@/components/brand";
import { PendingButton } from "@/components/pending";
import { runtime } from "@/server/auth";
import { labels } from "@/server/demo";
import { signIn } from "../actions";

export const dynamic = "force-dynamic";

export default async function SignIn({ searchParams }: PageProps<"/sign-in">) {
  const demo = (await runtime(true)).mode === "demo";
  const error = (await searchParams).error;
  return <main className="grid min-h-dvh grid-rows-[auto_1fr] bg-white lg:grid-rows-1 lg:grid-cols-[44%_1fr]">
    <section className="flex flex-col justify-between bg-navy p-6 lg:p-[clamp(40px,5vw,96px)]">
      <Brand/>
      <div className="hidden max-w-md lg:block">
        <div className="mb-9 flex items-center text-indigo-200">
          <FilePenLine size={28}/><span className="mx-4 h-px w-16 bg-slate-600"/>
          <ListChecks size={30}/><span className="mx-4 h-px w-16 bg-slate-600"/>
          <ShieldCheck size={29}/>
        </div>
        <p className="text-[clamp(38px,3.6vw,60px)] leading-[1.1] font-semibold tracking-[-.045em] text-white">From first draft<br/>to final decision.</p>
        <p className="mt-6 max-w-sm text-lg leading-8 text-slate-300">Create requests, review submissions and keep track of decisions in one workspace.</p>
      </div>
      <span className="hidden text-sm text-slate-400 lg:block">FlowDesk · Request management</span>
    </section>
    <section className="mx-auto w-full max-w-[460px] self-center px-7 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">{demo ? "Explore FlowDesk" : "Welcome back"}</h1>
      <p className="mt-2 mb-8 text-slate-600">{demo ? "Choose an account for this local demo." : "Sign in to your FlowDesk workspace."}</p>
      {error && <p role="alert" className="alert mb-5">{error === "expired" ? "Your session ended. Please sign in again." : "Sign-in failed. Check your credentials and workspace access."}</p>}
      <form action={signIn} className="grid gap-4">
        {demo ? labels.map(label => {
          const Icon = label === "Reviewer" ? ListChecks : FilePenLine;
          return <PendingButton key={label} name="account" value={label} className="flex items-center gap-4 rounded-xl border border-slate-200 p-4 font-semibold hover:border-indigo-400 hover:bg-indigo-50">
            <Icon size={20} className="text-indigo-600"/>{label}<ChevronRight className="ml-auto" size={18}/>
          </PendingButton>;
        }) : <>
          <label>Email address<input className="field" name="email" type="email" autoComplete="email" placeholder="you@company.com" required/></label>
          <label>Password<input className="field" name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required/></label>
          <PendingButton className="btn primary mt-3">Sign in<ArrowRight size={17}/></PendingButton>
        </>}
      </form>
      <p className="mt-7 text-sm leading-6 text-slate-500">{demo ? "Demo data resets when the server restarts." : "Need access? Contact your workspace administrator."}</p>
    </section>
  </main>;
}
