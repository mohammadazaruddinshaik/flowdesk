import { expect, it, vi } from "vitest";
import { resolveUser, supabaseRepository } from "./supabase";

vi.mock("server-only", () => ({}));
type Client = Parameters<typeof resolveUser>[0];

function session(profile: unknown, id: string | null = "actor") {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: profile, error: null }),
  };
  return {
    auth: { getUser: async () => ({ data: { user: id && { id, user_metadata: { role: "REVIEWER" } } } }) },
    from: () => query,
  } as unknown as Client;
}

it("uses only a verified user and provisioned role", async () => {
  await expect(resolveUser(session(null, null))).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  await expect(resolveUser(session(null))).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(resolveUser(session({ role: "ADMIN" }))).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await resolveUser(session({ role: "CREATOR" }))).toEqual({ id: "actor", role: "CREATOR" });
});

it.each([
  ["FD401", "UNAUTHENTICATED"], ["FD403", "FORBIDDEN"], ["FD404", "NOT_FOUND"],
  ["FD409", "STALE_VERSION"], ["FD410", "INVALID_TRANSITION"], ["FD422", "INVALID_INPUT"],
  ["XX000", "INTERNAL"],
])("maps database errors without leaking details %s", async (sql, code) => {
  const client = {
    rpc: () => ({ single: () => ({ error: { code: sql, message: "private SQL" } }) }),
  } as unknown as Client;
  const actor = { id: "actor", role: "CREATOR" } as const;
  const repo = supabaseRepository(client, actor);
  await expect(repo.transitionRequest(actor, "id", { action: "submit", expectedVersion: 1 }))
    .rejects.toMatchObject({ code, message: expect.not.stringContaining("private SQL") });
  await expect(repo.getRequest({ ...actor, id: "other" }, "id")).rejects.toMatchObject({ code: "FORBIDDEN" });
});

it("sends exact RPC argument names for a trusted Creator and sanitizes permission failures", async () => {
  const error = {
    code: "42501", message: "permission denied for schema auth",
    details: "private database context", hint: "private hint",
  };
  const rpc = vi.fn(() => ({ single: async () => ({ error }) }));
  const client = Object.assign(session({ role: "CREATOR" }), { rpc });
  const actor = await resolveUser(client);
  const repository = supabaseRepository(client, actor);
  const draft = { title: "Private title", description: "Private description" };
  const command = { action: "submit", expectedVersion: 1 } as const;
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("NODE_ENV", "development");
  try {
    await expect(repository.createDraft(actor, draft)).rejects.toMatchObject({
      code: "FORBIDDEN", message: "Operation not permitted.",
    });
    await expect(repository.transitionRequest(actor, "id", command)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(rpc.mock.calls).toEqual([
      ["create_draft", { payload: draft }],
      ["transition_request", { request_id: "id", payload: command }],
    ]);
    expect(warn.mock.calls).toEqual([
      ["[FlowDesk DB]", "create_draft", "42501", "schema auth"],
      ["[FlowDesk DB]", "transition_request", "42501", "schema auth"],
    ]);
  } finally {
    warn.mockRestore();
    vi.unstubAllEnvs();
  }
});
