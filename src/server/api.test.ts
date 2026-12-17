import { describe, afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST as extract } from "@/app/api/drafts/extract/route";
import { GET, POST } from "@/app/api/requests/route";
import { GET as detail } from "@/app/api/requests/[id]/route";
import { POST as change } from "@/app/api/requests/[id]/transitions/route";
import { demo, startSession } from "./demo";
import { configuration } from "./config";
import { respond } from "./http";

const state = vi.hoisted(() => ({ token: "", host: "localhost:3000" }));
vi.mock("server-only", () => ({}));
vi.mock("@supabase/ssr", () => ({ createServerClient: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: () => ({ get: () => ({ value: state.token }) }),
  headers: () => new Headers({ host: state.host }),
}));

const origin = "http://localhost:3000";
const draft = { title: " Title ", description: "Body" };
function post(input: unknown, source = origin) {
  return new Request(origin, { method: "POST", headers: {
    host: "localhost:3000", origin: source, "content-type": "application/json",
  }, body: typeof input === "string" ? input : JSON.stringify(input) });
}
const route = (id: string) => ({ params: Promise.resolve({ id }) });
const login = (label = "Creator A") => { state.token = startSession(label)!; };

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("FLOWDESK_MODE", "demo");
  for (const key of ["VERCEL", "NETLIFY", "RENDER"]) vi.stubEnv(key, undefined);
  state.token = "";
  state.host = "localhost:3000";
  Reflect.deleteProperty(globalThis, "flowdesk");
});
afterEach(() => { vi.unstubAllEnvs(); });

it("rejects expired, missing or forged sessions", async () => {
  for (const token of ["", "Reviewer", "CREATOR"]) {
    state.token = token;
    expect((await GET(new Request(origin))).status).toBe(401);
  }
  login();
  demo().sessions.get(state.token)!.expires = 0;
  expect((await GET(new Request(origin))).status).toBe(401);
});
it("fails closed on hosted or production demo configuration", () => {
  vi.stubEnv("FLOWDESK_MODE", undefined);
  expect(configuration).toThrow();
  vi.stubEnv("FLOWDESK_MODE", "demo");
  vi.stubEnv("VERCEL", "1");
  expect(configuration).toThrow();
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("NODE_ENV", "production");
  expect(configuration).toThrow();
  vi.stubEnv("FLOWDESK_MODE", "supabase");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
  expect(configuration).toThrow();
});
it("blocks nonlocal demo access", async () => {
  state.host = "example.org";
  expect((await GET(new Request(origin))).status).toBe(403);
});
it("rejects cross-origin, missing origin, oversized and malformed bodies", async () => {
  login();
  expect((await POST(post(draft, "https://elsewhere.example"))).status).toBe(403);
  expect((await POST(post(draft, ""))).status).toBe(403);
  expect((await POST(post("{"))).status).toBe(400);
  expect((await POST(post("x".repeat(82000)))).status).toBe(400);
});
it("reports invalid fields without writing", async () => {
  login();
  const response = await POST(post({ title: "", role: "CREATOR" }));
  expect(response.status).toBe(422);
  expect((await response.json()).error.fields).toMatchObject({
    title: expect.any(Array), role: expect.any(Array), description: expect.any(Array),
  });
  expect((await GET(new Request(origin + "?status=DRAFT&status=SUBMITTED"))).status).toBe(422);
  expect((await GET(new Request(origin + "?owner=b"))).status).toBe(422);
  expect((await detail(new Request(origin), route("bad"))).status).toBe(422);
  expect((await (await GET(new Request(origin))).json()).data.items).toEqual([]);
});
it("protects details and counts across a full request lifecycle", async () => {
  login();
  const created = await POST(post(draft));
  expect(created.status).toBe(201);
  expect(created.headers.get("cache-control")).toContain("no-store");
  const item = (await created.json()).data;
  expect(item).toMatchObject({ title: "Title", version: 1, status: "DRAFT" });
  const params = route(item.id);
  const read = () => detail(new Request(origin), params);
  const act = (action: string, expectedVersion: number) => change(post({ action, expectedVersion }), params);
  login("Creator B");
  expect((await read()).status).toBe(404);
  expect((await act("submit", 1)).status).toBe(404);
  login("Reviewer");
  expect((await read()).status).toBe(404);
  expect((await POST(post(draft))).status).toBe(403);
  login();
  expect((await act("submit", 1)).status).toBe(200);
  expect((await act("submit", 2)).status).toBe(409);
  expect((await act("approve", 2)).status).toBe(403);
  login("Reviewer");
  const list = await GET(new Request(origin + "?status=APPROVED"));
  expect((await list.json()).data).toMatchObject({ items: [], counts: { SUBMITTED: 1, DRAFT: 0 } });
  expect((await act("approve", 1)).status).toBe(409);
  expect((await act("approve", 2)).status).toBe(200);
  expect((await (await read()).json()).data).toMatchObject({ status: "APPROVED", version: 3 });
  expect((await act("reject", 3)).status).toBe(409);
});
it("redacts unexpected errors", async () => {
  const response = await respond(async () => { throw new Error("private detail"); });
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("private detail");
});

describe("assisted drafting", () => {
  beforeEach(() => {
    vi.stubEnv("AI_API_KEY", "fixture");
    vi.stubEnv("AI_MODEL", "test-model");
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("denies unauthenticated, cross-origin, reviewer and invalid requests before provider access", async () => {
    expect((await extract(post({ text: "hello" }))).status).toBe(401);
    login("Reviewer");
    expect((await extract(post({ text: "hello" }))).status).toBe(403);
    login();
    expect((await extract(post({ text: "hello" }, "https://wrong.example"))).status).toBe(403);
    expect((await extract(post({ text: "hello", status: "SUBMITTED" }))).status).toBe(422);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("returns a trimmed suggestion without creating or submitting a request", async () => {
    login();
    vi.mocked(fetch).mockResolvedValueOnce(provider(draft));
    const response = await extract(post({ text: "notes" }));
    expect(await response.json()).toEqual({ data: { title: "Title", description: "Body" } });
    expect((await (await GET(new Request(origin))).json()).data.items).toEqual([]);
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body))).toMatchObject({
      input: "notes", store: false, text: { format: { strict: true, type: "json_schema" } },
    });
  });

  it("rejects untrusted output and handles outages without blocking manual creation", async () => {
    login();
    vi.mocked(fetch).mockResolvedValueOnce(provider({ ...draft, action: "approve" }))
      .mockResolvedValueOnce(Response.json({ status: "incomplete" }))
      .mockRejectedValueOnce(new Error("sensitive detail"));
    for (const status of [502, 502, 503]) {
      const response = await extract(post({ text: "notes" }));
      expect(response.status).toBe(status);
      expect(await response.text()).not.toContain("sensitive detail");
    }
    vi.stubEnv("AI_API_KEY", "");
    expect((await extract(post({ text: "notes" }))).status).toBe(503);
    expect((await POST(post(draft))).status).toBe(201);
  });

  it("throttles by user, independently of the session cookie", async () => {
    login("Creator B");
    vi.mocked(fetch).mockImplementation(async () => provider(draft));
    for (let i = 0; i < 5; i++) expect((await extract(post({ text: "notes" }))).status).toBe(200);
    login("Creator B");
    expect((await extract(post({ text: "notes" }))).status).toBe(429);
    expect(fetch).toHaveBeenCalledTimes(5);
  });
});

function provider(value: unknown) {
  return Response.json({ status: "completed", output: [
    { type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] },
  ] });
}
