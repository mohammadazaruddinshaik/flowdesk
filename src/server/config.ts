import "server-only";
import { AppError } from "../domain/workflow";

export function configuration() {
  const mode = process.env.FLOWDESK_MODE;
  if ((!mode || mode === "demo") && process.env.NODE_ENV === "development" &&
    !process.env.VERCEL && !process.env.NETLIFY && !process.env.RENDER) {
    return { mode: "demo" } as const;
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (mode !== "supabase" || !url || !URL.canParse(url) || new URL(url).protocol !== "https:" ||
    !key?.startsWith("sb_publishable_")) throw new AppError("INTERNAL");
  return { mode, url, key } as const;
}
