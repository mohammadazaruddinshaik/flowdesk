import { useId, useState, type FormEvent } from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import type { Draft, Request } from "@/domain/workflow";
import { creation } from "@/domain/validation";
import { api, message } from "./api";
import { Modal } from "./request-ui";

export function NewRequest({ enabled, close, saved }: {
  enabled: boolean; close: () => void; saved: (row: Request) => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const [draft, setDraft] = useState({ title: "", description: "" });
  const [text, setText] = useState("");
  const [suggestion, setSuggestion] = useState<Draft>();
  const [busy, setBusy] = useState<"extract" | "save">();
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState(false);

  async function extract() {
    setError("");
    setSuggestion(undefined);
    setBusy("extract");
    try {
      setSuggestion(await api<Draft>("drafts/extract", { text }));
    } catch (e) { setError(message(e)); }
    finally { setBusy(undefined); }
  }

  const result = creation.safeParse(draft);
  const fields = invalid && !result.success ? result.error.flatten().fieldErrors : {};
  async function save(event: FormEvent) {
    event.preventDefault();
    setInvalid(true);
    if (!result.success || busy) return;
    setBusy("save");
    setError("");
    try {
      saved(await api<Request>("requests", result.data));
    } catch (e) { setError(message(e)); setBusy(undefined); }
  }

  return <Modal title="New request" busy={!!busy} close={close}>
    <details className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
      <summary className="cursor-pointer text-sm font-semibold text-indigo-800">
        <Sparkles size={16} className="mr-2 inline"/>Draft with AI
      </summary>
      {enabled ? <div className="mt-3 grid gap-3">
        <label>What do you need?
          <textarea value={text} disabled={!!busy} onChange={e => { setText(e.target.value); setSuggestion(undefined); }}
            maxLength={6000} rows={3} className="field" placeholder="I need a second monitor for…"/>
        </label>
        <p className="text-xs leading-5 text-slate-600">Only these notes will be sent to OpenAI. Leave out confidential information.</p>
        <button type="button" disabled={!text.trim() || !!busy} className="btn secondary justify-self-start" onClick={extract}>
          {busy === "extract" ? <><LoaderCircle size={16} className="animate-spin"/>Drafting…</> : "Generate suggestion"}
        </button>
        {suggestion && <div className="grid gap-2 rounded-lg bg-white p-4 text-sm wrap-anywhere" aria-live="polite">
          <strong>{suggestion.title}</strong><p className="whitespace-pre-wrap">{suggestion.description}</p>
          <button className="btn secondary" disabled={!!busy} onClick={() => {
            setDraft(suggestion); setSuggestion(undefined); setInvalid(false); setError("");
          }}>{draft.title || draft.description ? "Replace form with suggestion" : "Use suggestion"}</button>
        </div>}
      </div> : <p className="mt-2 text-sm text-slate-600">AI drafting is not configured for this workspace. Use the form below.</p>}
    </details>
    <form onSubmit={save} className="grid gap-5" noValidate>
      <div>
        <label htmlFor={titleId}>Title</label>
        <input id={titleId} aria-describedby={fields.title ? titleId + "-error" : undefined}
          className="field" required placeholder="Give your request a clear title" disabled={!!busy}
          value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} aria-invalid={!!fields.title}/>
        {fields.title && <span id={titleId + "-error"} className="text-sm text-rose-700" role="alert">Enter a title of 1–160 characters.</span>}
      </div>
      <div>
        <label htmlFor={descriptionId}>Description</label>
        <textarea id={descriptionId} aria-describedby={fields.description ? descriptionId + "-error" : undefined}
          className="field" required rows={5} placeholder="Explain what you need and why." disabled={!!busy}
          value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} aria-invalid={!!fields.description}/>
        {fields.description && <span id={descriptionId + "-error"} className="text-sm text-rose-700" role="alert">Enter a description of 1–5,000 characters.</span>}
      </div>
      <p className="text-sm text-slate-500">Check your wording before saving. Saved drafts can be submitted or cancelled, but their text is final.</p>
      {error && <div role="alert" className="alert">{error}</div>}
      <div className="flex justify-end gap-3">
        <button type="button" className="btn secondary" onClick={close} disabled={!!busy}>Close</button>
        <button className="btn primary" disabled={!!busy}>{busy === "save" ? "Saving…" : "Save draft"}</button>
      </div>
    </form>
  </Modal>;
}
