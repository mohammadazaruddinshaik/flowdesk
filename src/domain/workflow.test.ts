import { describe, expect, it } from "vitest";
import { actions, statuses, validateTransition, visible, type Request, type User } from "./workflow";
import { creation, extractionInput, extractionOutput, parse, requestId, statusFilter, transition } from "./validation";
import { RequestService } from "./service";
import { memoryRepository } from "../server/memory";

const owner: User = { id: "a", role: "CREATOR" };
const other: User = { id: "b", role: "CREATOR" };
const reviewer: User = { id: "c", role: "REVIEWER" };
const draft = { title: "Title", description: "Body" };
const base: Request = { ...draft, id: crypto.randomUUID(), createdBy: owner.id,
  version: 1, status: "DRAFT", createdAt: "", updatedAt: "" };
const allowed = new Map([
  ["a DRAFT submit", "SUBMITTED"], ["a DRAFT cancel", "CANCELLED"],
  ["a SUBMITTED cancel", "CANCELLED"], ["c SUBMITTED approve", "APPROVED"],
  ["c SUBMITTED reject", "REJECTED"],
]);

for (const actor of [owner, other, reviewer]) {
  describe(actor.id, () => {
    for (const status of statuses) {
      const row = { ...base, status };
      it("visibility " + status, () => {
        expect(visible(actor, row)).toBe(actor === owner ||
          (actor === reviewer && !["DRAFT", "CANCELLED"].includes(status)));
      });
      for (const action of actions) {
        const key = [actor.id, status, action].join(" ");
        it(key, () => {
          const run = () => validateTransition(actor, row, action);
          if (allowed.has(key)) expect(run()).toBe(allowed.get(key));
          else expect(run).toThrow();
        });
      }
    }
  });
}

describe("strict contracts", () => {
  for (const [index, input] of [
    {}, { ...draft, title: " " }, { ...draft, description: null }, { ...draft, role: "REVIEWER" },
    { ...draft, createdBy: "other" }, { ...draft, status: "SUBMITTED" }, { ...draft, title: "x".repeat(161) },
    { ...draft, description: "x".repeat(5001) }, { ...draft, title: "\0" },
  ].entries()) {
    it("invalid draft " + index, () => expect(creation.safeParse(input).success).toBe(false));
  }
  for (const [index, input] of [
    {}, { action: "approve" }, { action: "submit", expectedVersion: 0 },
    { action: "cancel", expectedVersion: 1.1 }, { action: "reject", expectedVersion: "1" },
    { action: "approve", expectedVersion: 1, status: "APPROVED" }, { action: "edit", expectedVersion: 1 },
  ].entries()) {
    it("invalid command " + index, () => expect(transition.safeParse(input).success).toBe(false));
  }
  it("trims and checks extraction output", () => {
    expect(parse(extractionOutput, { ...draft, title: " Title " })).toEqual(draft);
    expect(() => parse(extractionOutput, { ...draft, action: "submit" })).toThrow();
    expect(parse(extractionInput, { text: " hi " })).toEqual({ text: "hi" });
    expect(() => parse(extractionInput, { text: "x".repeat(6001) })).toThrow();
  });
  it("checks identifiers and filters", () => {
    expect(() => parse(requestId, "not-uuid")).toThrow();
    expect(() => parse(statusFilter, { status: "ALL" })).toThrow();
    expect(parse(statusFilter, { status: " DRAFT " }).status).toBe("DRAFT");
  });
});

it("isolates stores, owners and returned copies", async () => {
  const repo = memoryRepository();
  const item = await repo.createDraft(owner, draft);
  item.status = "APPROVED";
  expect((await repo.getRequest(owner, item.id))?.status).toBe("DRAFT");
  expect(await repo.getRequest(other, item.id)).toBeNull();
  expect(await memoryRepository().listRequests(owner)).toEqual([]);
  await expect(repo.createDraft(reviewer, draft)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(repo.transitionRequest(other, item.id, { action: "cancel", expectedVersion: 1 }))
    .rejects.toMatchObject({ code: "NOT_FOUND" });
});

it("allows exactly one concurrent decision, with one version bump", async () => {
  const repo = memoryRepository();
  const creator = new RequestService(owner, repo);
  const review = new RequestService(reviewer, repo);
  const { id } = await creator.createDraft(draft);
  await creator.transitionRequest(id, { action: "submit", expectedVersion: 1 });
  const results = await Promise.allSettled([
    review.transitionRequest(id, { action: "approve", expectedVersion: 2 }),
    review.transitionRequest(id, { action: "reject", expectedVersion: 2 }),
    creator.transitionRequest(id, { action: "cancel", expectedVersion: 2 }),
  ]);
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect((await creator.getRequest(id)).version).toBe(3);
  await expect(creator.transitionRequest(id, { action: "cancel", expectedVersion: 2 }))
    .rejects.toMatchObject({ code: "STALE_VERSION" });
});
