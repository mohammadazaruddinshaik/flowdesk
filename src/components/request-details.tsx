import { useState } from "react";
import { actions, validateTransition, type Request, type RequestAction, type User } from "@/domain/workflow";
import { api, ApiError, message } from "./api";
import { Badge, Modal, Progress, timestamp } from "./request-ui";

const verbs = { submit: "Submit for review", cancel: "Cancel request", approve: "Approve", reject: "Reject" };

export function RequestDetails({ row, actor, close, changed, stale }: {
  row: Request; actor: User; close: () => void; changed: (row: Request) => void; stale: () => void;
}) {
  const [confirm, setConfirm] = useState<RequestAction>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const allowed = actions.filter(action => {
    try { validateTransition(actor, row, action); return true; }
    catch { return false; }
  });

  async function transition(action: RequestAction) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      changed(await api<Request>("requests/" + row.id + "/transitions", { action, expectedVersion: row.version }));
    } catch (e) {
      if (e instanceof ApiError && [404, 409].includes(e.status)) stale();
      else setError(message(e));
      setBusy(false);
    }
  }

  return <Modal close={close} busy={busy} title="Request details">
    <div className="grid gap-3"><Badge status={row.status}/>
      <h3 className="text-xl font-semibold wrap-anywhere">{row.title}</h3>
      <p tabIndex={0} className="max-h-[28dvh] overflow-auto leading-6 wrap-anywhere whitespace-pre-wrap text-slate-600">{row.description}</p>
    </div>
    <Progress status={row.status} version={row.version}/>
    <dl className="grid gap-4 text-sm sm:grid-cols-2">
      <div><dt className="mb-1 text-slate-500">Created</dt><dd>{timestamp(row.createdAt, true)}</dd></div>
      <div><dt className="mb-1 text-slate-500">Last updated</dt><dd>{timestamp(row.updatedAt, true)}</dd></div>
    </dl>
    {error && <p role="alert" className="alert">{error}</p>}
    {confirm ? <div className="grid gap-4 border-t border-slate-200 pt-5">
      <p role="alert" className="text-sm font-medium">{confirm === "cancel" ? "Cancel" : verbs[confirm]} this request? This decision is final.</p>
      <div className="flex flex-wrap justify-end gap-2">
        <button disabled={busy} className="btn secondary" onClick={() => setConfirm(undefined)}>Go back</button>
        <button disabled={busy} className={"btn " + (confirm === "approve" ? "primary" : "danger")}
          onClick={() => transition(confirm)}>{busy ? "Saving…" : "Confirm " + (confirm === "cancel" ? "cancellation" : confirm === "approve" ? "approval" : "rejection")}</button>
      </div>
    </div> : <div className="flex flex-wrap justify-end gap-2">
      {!allowed.length && <button className="btn secondary" onClick={close}>Close details</button>}
      {allowed.map(action => {
        const negative = action === "reject" || action === "cancel";
        return <button key={action} className={"btn " + (negative ? "secondary order-first text-rose-700" : "primary")}
          disabled={busy} onClick={() => action === "submit" ? transition(action) : setConfirm(action)}>
          {busy && action === "submit" ? "Submitting…" : verbs[action]}
        </button>;
      })}
    </div>}
  </Modal>;
}
