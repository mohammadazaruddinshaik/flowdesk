import { LoaderCircle } from "lucide-react";

export default function Loading() {
  return <div role="status" className="flex min-h-dvh items-center justify-center gap-3 text-sm text-slate-600">
    <LoaderCircle size={20} className="animate-spin text-indigo-600"/>Loading FlowDesk…
  </div>;
}
