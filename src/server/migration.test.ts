import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { actions, statuses, validateTransition, visible, type Request, type User } from "../domain/workflow";

// PGlite runs the migration in real single-session PostgreSQL. Only the Auth schema is simulated.
const db = new PGlite();
const owner: User = { id: crypto.randomUUID(), role: "CREATOR" };
const other: User = { id: crypto.randomUUID(), role: "CREATOR" };
const reviewer: User = { id: crypto.randomUUID(), role: "REVIEWER" };
const actors = { owner, other, reviewer };
const sql = readFileSync("supabase/migrations/202612170001_flowdesk.sql", "utf8");

const smoke = readFileSync("supabase/checks/workflow_smoke.sql", "utf8");
const repair = readFileSync("supabase/migrations/202612170002_writer_identity.sql", "utf8");
const access = readFileSync("supabase/checks/writer_access.sql", "utf8");

beforeAll(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql
      as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''), current_setting('app.uid'))::uuid $$;
    grant usage on schema auth to authenticated;
  `);
  await db.exec(sql);
  for (const actor of Object.values(actors)) {
    await db.query("insert into auth.users values ($1)", [actor.id]);
    await db.query("insert into profiles values ($1,$2)", [actor.id, actor.role]);
  }
  // Simulate managed postgres lacking WITH GRANT OPTION for the Auth schema.
  await db.exec("revoke usage on schema auth from flowdesk_writer");
  const before = await db.exec(smoke);
  expect(before.at(-2)?.rows).toEqual([{ diagnostic: "create_draft 42501 permission denied for schema auth" }]);
  await signIn(owner);
  for (const query of [
    "select * from create_draft('{\"title\":\"Sample\",\"description\":\"Body\"}')",
    "select * from transition_request(gen_random_uuid(),'{\"action\":\"submit\",\"expectedVersion\":1}')",
  ]) {
    await expect(db.query(query)).rejects.toMatchObject({
      code: "42501", message: "permission denied for schema auth",
    });
  }
  await db.exec(`
    reset role;
    revoke execute on function auth.uid() from public, flowdesk_writer;
    grant execute on function auth.uid() to authenticated;
  `);
  await db.exec(repair);
}, 30000);

it("exercises both repaired RPCs as authenticated users and rolls the sample back", async () => {
  await db.exec("reset role");
  const before = await db.query("select count(*) from requests");
  const result = await db.exec(smoke);
  expect(result.at(-2)?.rows).toEqual([{ diagnostic: "PASS: DRAFT v1 -> SUBMITTED v2 -> APPROVED v3" }]);
  expect((await db.query("select count(*) from requests")).rows).toEqual(before.rows);
});

it("preserves restricted ownership, RLS, RETURNING and RPC grants without writer Auth access", async () => {
  await db.exec("reset role");
  const { rows } = await db.query(access);
  expect(rows[0]).toEqual({
    writer_auth_usage: false, writer_uid_execute: false, writer_public_usage: true,
    writer_private_usage: true, writer_clean_execute: true, writer_reads_profiles: true,
    writer_reads_returning: true, writer_insert_columns: true, writer_update_columns: true,
    rls_enabled: true, restricted_writer: true, direct_writes_blocked: true,
    rpc_grants_and_owner: true, both_use_helper: true,
  });
  await signIn(owner);
  await expect(db.query("select flowdesk_private.current_user_id()")).rejects.toMatchObject({ code: "42501" });
});
afterAll(async () => { await db.close(); });

async function signIn(actor: User) {
  await db.exec("reset role; set role authenticated");
  await db.query("select set_config('app.uid',$1,false)", [actor.id]);
}

for (const [label, actor] of Object.entries(actors)) {
  for (const status of statuses) {
    for (const action of actions) {
      it([label, status, action].join(" "), async () => {
        const row: Request = {
          id: crypto.randomUUID(), title: "Title", description: "Body", status, version: 1,
          createdBy: owner.id, createdAt: "", updatedAt: "",
        };
        await db.exec("reset role");
        await db.query("insert into requests(id,created_by,title,description,status) values ($1,$2,$3,$4,$5)",
          [row.id, owner.id, row.title, row.description, status]);
        await signIn(actor);
        const read = await db.query("select * from requests where id=$1", [row.id]);
        expect(read.rows.length).toBe(visible(actor, row) ? 1 : 0);

        let target;
        try {
          target = validateTransition(actor, row, action);
        } catch (error) {
          expect(error).toMatchObject({ code: expect.stringMatching(/^(FORBIDDEN|INVALID_TRANSITION)$/) });
        }
        const mutation = db.query("select * from transition_request($1,$2)",
          [row.id, JSON.stringify({ action, expectedVersion: 1 })]);
        if (target) {
          expect((await mutation).rows).toMatchObject([{ status: target, version: 2 }]);
        } else {
          await expect(mutation).rejects.toMatchObject({ code: expect.stringMatching(/^FD(403|404|410)$/) });
        }
        await db.exec("reset role");
        const stored = await db.query("select status,version from requests where id=$1", [row.id]);
        expect(stored.rows).toEqual([{ status: target ?? status, version: target ? 2 : 1 }]);
      });
    }
  }
}

it("denies direct writes, anonymous access, forged ownership and stale decisions", async () => {
  await db.exec("reset role; set role anon");
  await expect(db.query("select * from requests")).rejects.toMatchObject({ code: "42501" });
  await expect(db.query("select * from create_draft('{}')")).rejects.toMatchObject({ code: "42501" });
  await signIn(owner);
  for (const statement of [
    "update profiles set role='REVIEWER'", "update requests set status='APPROVED'",
    "delete from requests", "insert into requests default values",
  ]) await expect(db.query(statement)).rejects.toMatchObject({ code: "42501" });
  const draft = { title: " Title ", description: "Body" };
  const create = (payload: unknown) => db.query<{ id: string }>("select * from create_draft($1)", [JSON.stringify(payload)]);
  for (const invalid of [{ ...draft, createdBy: other.id }, { ...draft, title: "  " }, { ...draft, description: 1 }]) {
    await expect(create(invalid)).rejects.toMatchObject({ code: "FD422" });
  }
  const { rows } = await create(draft);
  expect(rows).toMatchObject([{ created_by: owner.id, title: "Title", version: 1, status: "DRAFT" }]);
  const change = (payload: unknown) => db.query("select * from transition_request($1,$2)", [rows[0].id, JSON.stringify(payload)]);
  await expect(change({ action: "submit" })).rejects.toMatchObject({ code: "FD422" });
  await expect(change({ action: "submit", expectedVersion: 1, status: "APPROVED" })).rejects.toMatchObject({ code: "FD422" });
  await change({ action: "submit", expectedVersion: 1 });
  await signIn(reviewer);
  await expect(create(draft)).rejects.toMatchObject({ code: "FD403" });
  await expect(change({ action: "reject", expectedVersion: 1 })).rejects.toMatchObject({ code: "FD409" });
});
