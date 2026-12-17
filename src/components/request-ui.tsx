import { useEffect, useRef, type ReactNode } from "react";
import { Ban, Check, CircleCheck, CircleX, Clock3, FilePenLine, Files, X } from "lucide-react";
import type { RequestStatus } from "@/domain/workflow";

export const meta = {
  ALL: { label: "Total requests", icon: Files, tone: "bg-indigo-50 text-indigo-700" },
  DRAFT: { label: "Draft", icon: FilePenLine, tone: "bg-slate-100 text-slate-600" },
  SUBMITTED: { label: "Submitted", icon: Clock3, tone: "bg-amber-50 text-amber-800" },
  APPROVED: { label: "Approved", icon: CircleCheck, tone: "bg-emerald-50 text-emerald-800" },
  REJECTED: { label: "Rejected", icon: CircleX, tone: "bg-rose-50 text-rose-700" },
  CANCELLED: { label: "Cancelled", icon: Ban, tone: "bg-zinc-100 text-zinc-600" },
};

export function Badge({ status }: { status: RequestStatus }) {
  const { label, tone } = meta[status];
  return <span className={"inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium " + tone}>
    <span className="size-1.5 rounded-full bg-current"/>{label}
  </span>;
}

export function Progress({ status, version }: { status: RequestStatus; version: number }) {
  const final = status !== "DRAFT" && status !== "SUBMITTED";
  const steps = ["Draft"];
  if (status !== "CANCELLED" || version > 2) steps.push("Submitted");
  steps.push(final ? meta[status].label : "Decision");
  const index = final ? steps.length - 1 : status === "SUBMITTED" ? 1 : 0;
  return <ol aria-label="Request progress" className="flex gap-2 rounded-xl bg-slate-50 px-4 py-5">
    {steps.map((step, i) => <li key={step} aria-current={i === index ? "step" : undefined}
      className={"flex items-start gap-2 text-xs font-medium not-last:flex-1 " + (i > index ? "text-slate-500" : "text-slate-800")}>
      <span className="grid justify-items-center gap-2">
        <span className={"grid size-7 place-items-center rounded-full " + (i < index ? "bg-indigo-600 text-white" : i === index ? "ring-2 ring-current " + meta[status].tone : "border border-slate-300")}>
          {i < index ? <Check size={15}/> : i + 1}
        </span>{step}
      </span>
      {i + 1 < steps.length && <span className={"mt-3.5 h-px flex-1 " + (i < index ? "bg-indigo-400" : "bg-slate-300")}/>}
    </li>)}
  </ol>;
}

export function Modal({ title, close, busy, children }: {
  title: string; close: () => void; busy: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={e => { e.preventDefault(); if (!busy) close(); }}
    className="m-auto max-h-[92dvh] w-[min(580px,94vw)] rounded-2xl bg-white text-slate-900 shadow-xl backdrop:bg-slate-950/45">
    <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-7">
      <h2 id="dialog-title" className="text-lg font-semibold">{title}</h2>
      <button className="icon-btn" aria-label="Close dialog" disabled={busy} onClick={close}><X size={19}/></button>
    </header>
    <div className="grid gap-5 p-5 sm:p-7">{children}</div>
  </dialog>;
}

export function timestamp(value: string, full = false) {
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
    ...(full ? { hour: "numeric", minute: "2-digit", timeZoneName: "short" } : {}),
  }).format(new Date(value));
}
