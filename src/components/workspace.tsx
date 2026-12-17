"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDownUp, ChevronLeft, ChevronRight, CircleCheck, FilePenLine, FileText,
  History, Inbox, Layers, ListFilter, LogOut, Menu, Plus, RefreshCw, Search, X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { signOut } from "@/app/actions";
import { statuses, type Request, type RequestStatus, type User } from "@/domain/workflow";
import { api, message } from "./api";
import { Brand } from "./brand";
import { PendingButton } from "./pending";
import { NewRequest } from "./new-request";
import { RequestDetails } from "./request-details";
import { Badge, meta, timestamp } from "./request-ui";

type View = RequestStatus | "ALL" | "HISTORY";
const pageSize = 8;
const creatorMetrics = ["ALL", ...statuses] as const;
const reviewerMetrics = ["SUBMITTED", "APPROVED", "REJECTED"] as const;
const sections = {
  ALL: { label: "My requests", icon: Layers },
  DRAFT: { label: "Drafts", icon: FilePenLine },
  SUBMITTED: { label: "Review queue", icon: Inbox },
  HISTORY: { label: "Decision history", icon: History },
};
const creatorNav = ["ALL", "DRAFT", "HISTORY"] as const;
const reviewerNav = ["SUBMITTED", "HISTORY"] as const;

export function Workspace({ actor, initial, ai, account }: {
  actor: User; initial: Request[]; ai: boolean; account: string;
}) {
  const router = useRouter();
  const reviewer = actor.role === "REVIEWER";
  const [items, setItems] = useState(initial);
  const [view, setView] = useState<View>(reviewer ? "SUBMITTED" : "ALL");
  const [query, setQuery] = useState("");
  const [oldest, setOldest] = useState(false);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Request>();
  const selectionChanged = selected && !items.some(row => row.id === selected.id && row.version === selected.version);
  const [creating, setCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [mobile, setMobile] = useState(false);
  const generation = useRef(0);
  const metrics = reviewer ? reviewerMetrics : creatorMetrics;
  const navigation = reviewer ? reviewerNav : creatorNav;
  const history = view === "HISTORY" || view === "APPROVED" || view === "REJECTED";
  const current = history ? "HISTORY" : reviewer ? "SUBMITTED" : view === "DRAFT" ? "DRAFT" : "ALL";
  const counts = { ALL: items.length, DRAFT: 0, SUBMITTED: 0, APPROVED: 0, REJECTED: 0, CANCELLED: 0 };
  for (const row of items) counts[row.status]++;
  const needle = query.trim().toLowerCase();
  const filtered = items.filter(row => {
    if (view === "HISTORY" ? !["APPROVED", "REJECTED"].includes(row.status) : view !== "ALL" && row.status !== view) return false;
    return !needle || [row.title, row.description].some(value => value.toLowerCase().includes(needle));
  }).sort((a,b) => (Date.parse(b.updatedAt) - Date.parse(a.updatedAt)) * (oldest ? -1 : 1));
  const last = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const activePage = Math.min(page, last);
  const start = activePage * pageSize;

  function navigate(destination: View) {
    setView(destination); setPage(0); setMobile(false); setNotice("");
  }
  async function refresh() {
    const ticket = ++generation.current;
    setRefreshing(true);
    try {
      const result = await api<{ items: Request[] }>("requests");
      if (ticket === generation.current) { setItems(result.items); setError(""); }
    } catch (e) {
      if (ticket === generation.current) setError(message(e));
    } finally {
      if (ticket === generation.current) setRefreshing(false);
    }
  }
  useEffect(() => {
    const expired = () => router.replace("/sign-in?error=expired");
    window.addEventListener("flowdesk:expired", expired);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("flowdesk:expired", expired);
    };
  }, [router]);

  function changed(row: Request) {
    ++generation.current;
    setRefreshing(false);
    setItems(rows => [row, ...rows.filter(r => r.id !== row.id)]);
    setError("");
    if (creating) {
      setCreating(false); setQuery(""); navigate("ALL"); setOldest(false); setSelected(row);
    } else setSelected(undefined);
    setNotice(row.status === "DRAFT" ? "Draft saved." : "Request " + meta[row.status].label.toLowerCase() + ".");
  }

  const newButton = <button onClick={() => setCreating(true)} className="btn primary"><Plus size={18}/>New request</button>;
  const sidebar = <>
    <div className="flex items-center justify-between px-2 pb-10"><Brand/>
      <button className="p-2 lg:hidden" aria-label="Close navigation" onClick={() => setMobile(false)}><X size={20}/></button>
    </div>
    <p className="mb-3 px-3 text-[11px] font-semibold tracking-[.13em] text-slate-400 uppercase">Workspace</p>
    <nav className="grid gap-1">
      {navigation.map(key => {
        const { label, icon: Icon } = sections[key];
        return <button key={key} onClick={() => { navigate(key); setQuery(""); }} aria-current={current === key ? "page" : undefined}
          className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-slate-300 hover:bg-white/5 aria-current:bg-indigo-500/25 aria-current:text-white">
          <Icon size={18}/>{label}
          {key !== "HISTORY" && <span className="ml-auto rounded-md bg-white/10 px-2 py-0.5 text-xs">{counts[key]}</span>}
        </button>;
      })}
    </nav>
    <div className="mt-auto border-t border-white/10 pt-5">
      <div className="flex items-center gap-3 px-2">
        <span className="grid size-9 place-items-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-800">{account[0].toUpperCase()}</span>
        <div className="min-w-0"><p className="truncate text-sm font-medium">{account}</p>
          <p className="text-xs text-slate-400">{reviewer ? "Reviewer" : "Creator"} workspace</p></div>
      </div>
      <form action={signOut}><PendingButton className="mt-4 flex w-full items-center gap-3 rounded-lg p-3 text-sm text-slate-300 hover:bg-white/10"><LogOut size={17}/>Sign out</PendingButton></form>
    </div>
  </>;

  return <div className="min-h-dvh lg:pl-60">
    <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col overflow-auto bg-navy px-4 py-7 text-white lg:flex">{sidebar}</aside>
    {mobile && <MobileNav close={() => setMobile(false)}>{sidebar}</MobileNav>}
    <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-5 sm:px-9">
      <div className="flex items-center gap-3 text-sm">
        <button className="icon-btn lg:hidden" aria-label="Open navigation" onClick={() => setMobile(true)}><Menu size={20}/></button>
        <span className="font-semibold text-indigo-700 lg:hidden">FlowDesk</span>
        <span className="hidden text-slate-500 lg:inline">Workspace</span>
        <ChevronRight size={14} className="text-slate-400"/>{reviewer ? "Reviewer" : "Creator"}
      </div>
      <button className="flex items-center gap-2 rounded-md p-2 text-sm text-slate-600 hover:bg-slate-100"
        disabled={refreshing} onClick={() => { setNotice(""); void refresh(); }}>
        <RefreshCw size={15} className={refreshing ? "animate-spin" : ""}/>{refreshing ? "Updating…" : "Refresh"}
      </button>
    </header>
    <main className="mx-auto max-w-[1500px] px-4 py-7 sm:px-9 sm:py-9">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-[28px] font-semibold tracking-[-.035em]">{sections[current].label}</h1>
          <p className="mt-1 text-sm text-slate-500">{history ? "Review past approvals and rejections." : reviewer ? "Inspect submitted requests and record your decisions." : "Create, submit and track your requests."}</p>
        </div>
        {!reviewer && newButton}
      </div>
      <div className={"mb-7 grid gap-3 " + (reviewer ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-3 xl:grid-cols-6")}>
        {metrics.map(key => {
          const { label, icon: Icon, tone } = meta[key];
          return <button key={key} aria-pressed={view === key} onClick={() => navigate(key)}
            className="panel flex flex-col items-start gap-3 p-3 text-left hover:border-indigo-300 aria-pressed:border-indigo-500 aria-pressed:ring-1 aria-pressed:ring-indigo-500 sm:p-4">
            <span className="flex w-full flex-wrap items-center gap-2 text-[13px] font-medium text-slate-600">
              <span className={"rounded-lg p-1.5 " + tone}><Icon size={16}/></span>
              {reviewer && key === "SUBMITTED" ? "Pending review" : key === "DRAFT" ? "Drafts" : label}
            </span>
            <span className="text-2xl font-semibold tabular-nums">{counts[key]}</span>
          </button>;
        })}
      </div>
      {notice && <p role="status" className="mb-4 flex items-center gap-2 text-sm text-emerald-800"><CircleCheck size={17}/>{notice}</p>}
      {error && <p className="alert mb-4" role="alert">{error}</p>}
      <section className="panel overflow-hidden" aria-label="Request list" aria-busy={refreshing}>
        <div className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
          <div className="relative w-full sm:mr-auto sm:w-[min(42%,380px)]">
            <Search size={17} className="absolute top-3 left-3 text-slate-400"/>
            <input aria-label="Search requests" type="search" placeholder="Search title or description" value={query}
              onChange={e => { setQuery(e.target.value); setPage(0); }} className="control w-full pl-10"/>
          </div>
          <div className="relative">
            <ListFilter size={16} className="pointer-events-none absolute top-3 left-3"/>
            <select aria-label="Filter status" className="control pl-9" value={view} onChange={e => navigate(e.target.value as View)}>
              {metrics.map(key => <option key={key} value={key}>{key === "ALL" ? "All statuses" : meta[key].label}</option>)}
              <option value="HISTORY">Decisions</option>
            </select>
          </div>
          <button aria-label={oldest ? "Sort by latest update" : "Sort by oldest update"} className="control flex items-center gap-2" onClick={() => { setOldest(!oldest); setPage(0); }}><ArrowDownUp size={15}/>{oldest ? "Oldest" : "Latest"}</button>
        </div>
        <div className="hidden grid-cols-[minmax(0,1fr)_140px_140px_20px] gap-4 border-y border-slate-200 bg-slate-50 px-6 py-3 text-xs font-semibold text-slate-500 md:grid">
          <span>Request</span><span>Status</span><span>Last updated</span>
        </div>
        {filtered.length ? <>
          <ul className="divide-y divide-slate-100">
            {filtered.slice(start, start + pageSize).map(row => <li key={row.id}>
              <button className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-5 py-4 text-left hover:bg-indigo-50/50 md:grid-cols-[minmax(0,1fr)_140px_140px_20px] md:gap-4 md:px-6"
                onClick={() => setSelected(row)}>
                <span className="col-span-2 flex min-w-0 items-center gap-3 md:col-span-1">
                  <FileText size={20} className="hidden shrink-0 text-slate-400 sm:block"/>
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold">{row.title}</span>
                    <span className="mt-1 block truncate text-[13px] text-slate-500">{row.description}</span></span>
                </span>
                <Badge status={row.status}/><time className="text-[13px] text-slate-500" dateTime={row.updatedAt}>{timestamp(row.updatedAt)}</time>
                <ChevronRight className="hidden text-slate-400 md:block" size={17}/>
              </button>
            </li>)}
          </ul>
          <footer className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-sm text-slate-500">
            {start + 1}–{Math.min(start + pageSize, filtered.length)} of {filtered.length}
            <div className="flex gap-1">
              <button className="icon-btn" aria-label="Previous page" disabled={!activePage} onClick={() => setPage(activePage - 1)}><ChevronLeft size={18}/></button>
              <button className="icon-btn" aria-label="Next page" disabled={activePage === last} onClick={() => setPage(activePage + 1)}><ChevronRight size={18}/></button>
            </div>
          </footer>
        </> : <div className="grid justify-items-center gap-3 border-t border-slate-100 px-6 py-16 text-center">
          <span className="mb-1 rounded-2xl bg-indigo-50 p-4 text-indigo-600"><Inbox size={30}/></span>
          <h2 className="font-semibold">{needle ? "No matching requests" : history ? "No decisions here yet" : reviewer ? "Your queue is clear" : "No requests here yet"}</h2>
          <p className="max-w-sm text-sm text-slate-500">{needle ? "Try a different title or description." : reviewer ? "Use Refresh to check for new activity." : "Start a new request or choose another status."}</p>
          {(needle || view !== (reviewer ? "SUBMITTED" : "ALL")) &&
            <button className="btn secondary" onClick={() => { navigate(reviewer ? "SUBMITTED" : "ALL"); setQuery(""); }}>Reset filters</button>}
        </div>}
      </section>
    </main>
    {creating && <NewRequest enabled={ai} saved={changed} close={() => setCreating(false)}/>}
    {selectionChanged && <p role="status" className="fixed bottom-5 left-1/2 -translate-x-1/2 rounded-lg bg-navy p-4 text-sm text-white">
      This request changed. Reopen it to see the latest details.
      <button className="ml-3 underline" onClick={() => setSelected(undefined)}>Dismiss</button>
    </p>}
    {selected && !selectionChanged && <RequestDetails actor={actor} row={selected} close={() => setSelected(undefined)} changed={changed}
      stale={() => { setSelected(undefined); setNotice("This request changed. Check the latest list."); void refresh(); }}/>}
  </div>;
}

function MobileNav({ close, children }: { close: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={ref} aria-label="Workspace navigation" onCancel={close}
    className="fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-72 bg-navy text-white backdrop:bg-black/40">
    <div className="flex min-h-full flex-col px-4 py-6">{children}</div>
  </dialog>;
}
