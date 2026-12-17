"use client";

import { LoaderCircle } from "lucide-react";
import { useFormStatus } from "react-dom";
import type { ComponentProps } from "react";

export function PendingButton({ children, ...props }: ComponentProps<"button">) {
  const { pending, data } = useFormStatus();
  const busy = pending && (!props.name || data?.get(props.name) === props.value);
  return <button {...props} disabled={pending} aria-busy={busy}>
    {busy ? <><LoaderCircle className="animate-spin" size={18}/>Please wait…</> : children}
  </button>;
}
