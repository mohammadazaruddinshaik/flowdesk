import { act, button, checkItem, clickPost, dialog, draft, expect, find, request, row, search, test, transition } from "./workspace";

for (const action of ["approve", "reject"] as const) {
  test("Reviewer can " + action + " only after submission and confirmation", async ({ open }) => {
    const a = await open("CREATOR_A");
    const created = await draft(a);
    await a.reload();
    await find(a, created);
    await expect(dialog(a).getByText(created.description, { exact: true })).toBeVisible();
    const submitted = await act(a, created, "submit");
    const reviewer = await open("REVIEWER");
    await find(reviewer, submitted);
    await expect(button(reviewer, "Cancel request")).toHaveCount(0);
    await button(reviewer, "Approve").click();
    await button(reviewer, "Go back").click();
    const decision = await act(reviewer, submitted, action);
    await expect(row(reviewer, submitted.title)).toHaveCount(0);
    await button(reviewer, "Decision history").click();
    await find(reviewer, decision);
    await expect(button(reviewer, "Close details")).toBeVisible();
    expect(await transition(reviewer, decision, action === "approve" ? "reject" : "approve"))
      .toMatchObject({ http: 409, code: "INVALID_TRANSITION" });
    await a.reload();
    await find(a, decision);
    await expect(button(a, "Cancel request")).toHaveCount(0);
    expect(await transition(a, decision, "cancel")).toMatchObject({ http: 409, code: "INVALID_TRANSITION" });
    await checkItem(a, decision, decision.status, 3);
  });
}

for (const submitted of [false, true]) {
  test("Creator cancels a " + (submitted ? "submitted request" : "draft") + " and it stays private", async ({ open }) => {
    const a = await open("CREATOR_A");
    const created = await draft(a);
    const item = submitted ? await act(a, created, "submit") : created;
    if (submitted) await find(a, item);
    const cancelled = await act(a, item, "cancel");
    await a.reload();
    await find(a, cancelled);
    await expect(button(a, "Close details")).toBeVisible();
    expect(await transition(a, cancelled, "submit")).toMatchObject({ http: 409, code: "INVALID_TRANSITION" });
    const reviewer = await open("REVIEWER");
    expect((await request(reviewer, "/" + item.id)).http).toBe(404);
    await search(reviewer, item.title);
    await expect(row(reviewer, item.title)).toHaveCount(0);
    await checkItem(a, item, "CANCELLED", submitted ? 3 : 2);
  });
}

test("Creator B cannot access A's request and reviewers cannot create or access drafts", async ({ open }) => {
  const a = await open("CREATOR_A");
  const item = await draft(a);
  const b = await open("CREATOR_B");
  const reviewer = await open("REVIEWER");
  for (const outsider of [b, reviewer]) {
    await search(outsider, item.title);
    await expect(row(outsider, item.title)).toHaveCount(0);
    expect((await request(outsider, "/" + item.id)).http).toBe(404);
    expect((await transition(outsider, item, "submit")).http).toBe(404);
  }
  await expect(button(reviewer, "New request")).toHaveCount(0);
  expect((await request(reviewer, "", { title: item.title, description: item.description })).http).toBe(403);
  const submitted = await act(a, item, "submit");
  await b.reload();
  await search(b, item.title);
  await expect(row(b, item.title)).toHaveCount(0);
  expect((await transition(b, submitted, "cancel")).http).toBe(404);
  expect((await transition(a, submitted, "approve")).http).toBe(403);
  expect((await transition(reviewer, submitted, "cancel")).http).toBe(403);
  await checkItem(a, submitted, "SUBMITTED", 2);
  await find(a, submitted);
  await act(a, submitted, "cancel");
});

test("stale dialog refreshes without overwriting a newer submission", async ({ open }) => {
  const a = await open("CREATOR_A");
  const item = await draft(a);
  await button(a, "Cancel request").click();
  // Mutate through the same signed-in browser without focusing another tab.
  expect(await transition(a, item, "submit")).toMatchObject({ http: 200, version: 2 });
  const response = await clickPost(a, "Confirm cancellation", "/api/requests/" + item.id + "/transitions", 409);
  expect((await response.json()).error.code).toBe("STALE_VERSION");
  await expect(a.getByText(/This request changed/)).toBeVisible();
  await search(a, item.title);
  await expect(row(a, item.title)).toContainText("Submitted");
  await checkItem(a, item, "SUBMITTED", 2);
  await find(a, item);
  await act(a, { ...item, status: "SUBMITTED", version: 2 }, "cancel");
});

test("simultaneous approval, rejection and cancellation produce a single durable winner", async ({ open }) => {
  const a = await open("CREATOR_A");
  const submitted = await act(a, await draft(a), "submit");
  const first = await open("REVIEWER");
  const second = await open("REVIEWER");
  const results = await Promise.all([
    transition(first, submitted, "approve"), transition(second, submitted, "reject"), transition(a, submitted, "cancel"),
  ]);
  const winners = results.filter(result => result.http === 200);
  expect(winners).toHaveLength(1);
  const winner = winners[0];
  expect(winner.version).toBe(3);
  expect(["APPROVED", "REJECTED", "CANCELLED"]).toContain(winner.status);
  for (const result of results.filter(r => r !== winner)) {
    expect(result).toMatchObject(winner.status === "CANCELLED"
      ? { http: 404, code: "NOT_FOUND" } : { http: 409, code: "STALE_VERSION" });
  }
  await a.reload();
  await checkItem(a, submitted, winner.status, 3);
});
