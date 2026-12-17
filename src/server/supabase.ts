import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Repository } from "../domain/service";
import { AppError, statuses, type Request, type User } from "../domain/workflow";
import { z } from "zod";

const errors: Record<string, AppError["code"]> = {
  FD401: "UNAUTHENTICATED", FD403: "FORBIDDEN", FD404: "NOT_FOUND",
  FD409: "STALE_VERSION", FD410: "INVALID_TRANSITION", FD422: "INVALID_INPUT",
  "42501": "FORBIDDEN", PGRST301: "UNAUTHENTICATED", PGRST303: "UNAUTHENTICATED",
};

// Only fixed categories may reach diagnostics. Never log raw PostgREST errors,
// headers, SQL details, identities, JWTs or user-supplied text.
const deniedObjects = [
  "schema auth", "schema public", "schema flowdesk_private", "function uid",
  "function clean", "function create_draft", "function transition_request",
  "table profiles", "table requests", "type request_status", "type user_role",
];

function check(error: { code: string; message?: string } | null,
  operation: "profile" | "list" | "get" | "create_draft" | "transition_request") {
  if (!error) return;
  const known = Object.hasOwn(errors, error.code);
  const denied = deniedObjects.find(name => error.message === "permission denied for " + name);
  const reason = denied ?? (error.message?.includes("row-level security policy") ? "RLS" : "unknown");
  if (process.env.NODE_ENV === "development") {
    console.warn("[FlowDesk DB]", operation, known ? error.code : "unmapped", reason);
  }
  throw new AppError(known ? errors[error.code] : "INTERNAL");
}

const record = z.object({
  id: z.uuid(), created_by: z.uuid(), title: z.string(), description: z.string(),
  status: z.enum(statuses), version: z.number().int().positive(),
  created_at: z.string(), updated_at: z.string(),
}).transform(({ created_by, created_at, updated_at, ...rest }): Request => ({
  ...rest, createdBy: created_by, createdAt: created_at, updatedAt: updated_at,
}));

export async function resolveUser(client: SupabaseClient): Promise<User> {
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) throw new AppError("UNAUTHENTICATED");
  const result = await client.from("profiles").select("role").eq("id", user.id).maybeSingle();
  check(result.error, "profile");
  const role = result.data?.role;
  if (role !== "CREATOR" && role !== "REVIEWER") throw new AppError("FORBIDDEN");
  return { id: user.id, role };
}

// Each client is bound to one verified session. RLS/RPCs derive identity from that session.
export function supabaseRepository(client: SupabaseClient, user: User): Repository {
  function verify(actor: User) {
    if (actor.id !== user.id || actor.role !== user.role) throw new AppError("FORBIDDEN");
  }
  return {
    async listRequests(actor) {
      verify(actor);
      const rows: Request[] = [];
      // Page through PostgREST's server-side row cap before computing counts.
      for (;;) {
        const { data, error, count } = await client.from("requests").select("*", { count: "exact" })
          .order("created_at", { ascending: false }).order("id")
          .range(rows.length, rows.length + 499);
        check(error, "list");
        rows.push(...record.array().parse(data));
        if (!data?.length || rows.length >= (count ?? 0)) return rows;
      }
    },
    async getRequest(actor, id) {
      verify(actor);
      const { data, error } = await client.from("requests").select("*").eq("id", id).maybeSingle();
      check(error, "get");
      return data ? record.parse(data) : null;
    },
    async createDraft(actor, payload) {
      verify(actor);
      const { data, error } = await client.rpc("create_draft", { payload }).single();
      check(error, "create_draft");
      return record.parse(data);
    },
    async transitionRequest(actor, id, payload) {
      verify(actor);
      const { data, error } = await client.rpc("transition_request", { request_id: id, payload }).single();
      check(error, "transition_request");
      return record.parse(data);
    },
  };
}
