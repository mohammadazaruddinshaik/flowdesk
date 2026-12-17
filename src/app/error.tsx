"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="mx-auto max-w-md px-6 py-24">
    <h1 role="alert" className="text-xl font-semibold">Unable to load FlowDesk</h1>
    <p className="my-4 text-slate-600">Check your connection and workspace configuration.</p>
    <button className="btn primary" onClick={reset}>Try again</button>
  </main>;
}
