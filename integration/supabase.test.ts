import { afterAll, beforeAll, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadEnvFile } from "node:process";
import { existsSync } from "node:fs";

if (existsSync(".env.integration.local")) loadEnvFile(".env.integration.local");
function required(key: string) {
  const value = process.env[key];
  if (!value) throw new Error("Set " + key + " for an isolated test project");
  return value;
}
function fresh() {
  return createClient(required("TEST_SUPABASE_URL"), required("TEST_SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

const anonymous = fresh();
const creator = fresh();
const other = fresh();
const reviewer = fresh();
const secondReviewer = fresh();
const payload = { title: "FlowDesk integration", description: "Synthetic test record" };

beforeAll(async () => {
  for (const [client, name] of [
    [creator, "A"], [other, "B"], [reviewer, "REVIEWER"], [secondReviewer, "REVIEWER"],
  ] as const) {
    const { error } = await client.auth.signInWithPassword({
      email: required("TEST_" + name + "_EMAIL"), password: required("TEST_" + name + "_PASSWORD"),
    });
    expect(error).toBeNull();
  }
}, 30000);

afterAll(async () => {
  await Promise.all([creator, other, reviewer, secondReviewer].map(c => c.auth.signOut({ scope: "local" })));
});

async function draft() {
  const { data, error } = await creator.rpc("create_draft", { payload }).single();
  expect(error).toBeNull();
  const row = data as { id: string; status: string; version: number };
  expect(row).toMatchObject({ status: "DRAFT", version: 1 });
  return row.id;
}
const transition = (client: SupabaseClient, id: string, action: string, expectedVersion: number) =>
  client.rpc("transition_request", { request_id: id, payload: { action, expectedVersion } }).single();

async function visible(client: SupabaseClient, id: string) {
  const result = await client.from("requests").select("*").eq("id", id);
  expect(result.error).toBeNull();
  return result.data;
}

it("denies anonymous reads, profile edits and direct mutations", async () => {
  expect((await anonymous.from("requests").select("*")).error?.code).toBe("42501");
  expect((await anonymous.rpc("create_draft", { payload })).error?.code).toBe("42501");
  const id = await draft();
  const owner = (await visible(creator, id))![0].created_by;
  expect((await creator.from("profiles").update({ role: "REVIEWER" }).eq("id", owner)).error?.code).toBe("42501");
  expect((await creator.from("requests").insert({ ...payload, created_by: owner })).error?.code).toBe("42501");
  expect((await creator.from("requests").update({ status: "APPROVED" }).eq("id", id)).error?.code).toBe("42501");
  expect((await creator.from("requests").delete().eq("id", id)).error?.code).toBe("42501");
}, 20000);

it("checks direct RPC permissions, hidden records and stale versions", async () => {
  const id = await draft();
  expect(await visible(other, id)).toEqual([]);
  expect(await visible(reviewer, id)).toEqual([]);
  expect((await reviewer.rpc("create_draft", { payload })).error?.code).toBe("FD403");
  expect((await creator.rpc("create_draft", { payload: { ...payload, status: "APPROVED" } })).error?.code).toBe("FD422");
  expect((await transition(other, id, "submit", 1)).error?.code).toBe("FD404");
  expect((await transition(creator, id, "submit", 1)).error).toBeNull();
  expect(await visible(reviewer, id)).toHaveLength(1);
  expect((await transition(creator, id, "approve", 2)).error?.code).toBe("FD403");
  expect((await transition(reviewer, id, "reject", 1)).error?.code).toBe("FD409");
  expect((await transition(creator, id, "cancel", 2)).error).toBeNull();
  expect(await visible(reviewer, id)).toEqual([]);
  expect((await transition(creator, id, "cancel", 3)).error?.code).toBe("FD410");
}, 20000);

it("serializes decisions from independent authenticated clients", async () => {
  const id = await draft();
  expect((await transition(creator, id, "submit", 1)).error).toBeNull();
  const results = await Promise.all([
    transition(reviewer, id, "approve", 2),
    transition(secondReviewer, id, "reject", 2),
    transition(creator, id, "cancel", 2),
  ]);
  expect(results.filter(r => !r.error)).toHaveLength(1);
  for (const result of results) if (result.error) expect(["FD409", "FD404"]).toContain(result.error.code);
  expect(await visible(creator, id)).toMatchObject([{ version: 3 }]);
}, 20000);
