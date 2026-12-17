import type { Page } from "@playwright/test";
import { act, button, clickPost, dialog, draft, expect, find, fits, request, row, save, search, test, unique } from "./workspace";

test("unauthenticated navigation and API access are denied before and after logout", async ({ page, open }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(page.getByText("Creator A", { exact: true })).toHaveCount(0);
  expect((await request(page, "")).http).toBe(401);
  expect((await request(page, "", { title: unique(), description: "Unauthenticated" })).http).toBe(401);
  const signedIn = await open("LOGOUT");
  await button(signedIn, "Sign out").click();
  await expect(signedIn).toHaveURL(/\/sign-in$/);
  expect((await request(signedIn, "")).http).toBe(401);
  await signedIn.goto("/");
  await expect(signedIn).toHaveURL(/\/sign-in$/);
});

test("draft validation rejects blank, oversized and forged input", async ({ open }) => {
  const a = await open("CREATOR_A");
  const key = unique();
  await button(a, "New request").click();
  const form = dialog(a);
  const title = form.getByLabel(/^Title/);
  const description = form.getByLabel(/^Description/);
  await title.fill("   ");
  await button(a, "Save draft").click();
  await expect(form.getByRole("alert")).toHaveCount(2);
  await title.fill(key + "x".repeat(161));
  await description.fill("x".repeat(5001));
  await button(a, "Save draft").click();
  await expect(form.getByRole("alert")).toHaveCount(2);
  await button(a, "Close dialog").click();
  for (const invalid of [
    { title: key, description: " " },
    { title: key, description: "Synthetic", status: "APPROVED" },
    { title: key, description: "Synthetic", createdBy: crypto.randomUUID() },
    { title: key, description: "x".repeat(5001) },
  ]) expect(await request(a, "", invalid)).toMatchObject({ http: 422, code: "INVALID_INPUT" });
  await a.reload();
  await search(a, key);
  await expect(row(a, key)).toHaveCount(0);
});

async function metrics(page: Page) {
  const values = await page.locator("main button[aria-pressed]").evaluateAll(elements =>
    elements.map(element => Number(element.lastElementChild?.textContent)));
  return values;
}

test("desktop statistics, search, status filtering and chronological sorting reflect saved rows", async ({ open }) => {
  const a = await open("CREATOR_A");
  await fits(a);
  await expect(button(a, "Open navigation")).toBeHidden();
  const before = await metrics(a);
  expect(before).toHaveLength(6);
  expect(before[0]).toBe(before.slice(1).reduce((total, n) => total + n, 0));
  const group = unique();
  const descriptionKey = unique();
  const first = await draft(a, group + " First", descriptionKey);
  await button(a, "Close dialog").click();
  const second = await draft(a, group + " Second");
  await button(a, "Close dialog").click();
  await a.reload();
  await search(a, descriptionKey.toLowerCase());
  await expect(row(a, first.title)).toBeVisible();
  await expect(row(a, second.title)).toHaveCount(0);
  await search(a, group);
  const results = a.getByRole("region", { name: "Request list" }).getByRole("listitem");
  await expect(results).toHaveCount(2);
  await expect(results.first()).toContainText(second.title);
  await button(a, "Sort by oldest update").click();
  await expect(results.first()).toContainText(first.title);
  await button(a, "Sort by latest update").click();
  await expect(results.first()).toContainText(second.title);
  await find(a, first);
  await act(a, first, "cancel");
  await search(a, group);
  await a.getByLabel("Filter status").selectOption("DRAFT");
  await expect(results).toHaveCount(1);
  await expect(results.first()).toContainText(second.title);
  await a.getByLabel("Filter status").selectOption("CANCELLED");
  await expect(results).toHaveCount(1);
  await expect(results.first()).toContainText(first.title);
  expect(await metrics(a)).toEqual([before[0] + 2, before[1] + 1, before[2], before[3], before[4], before[5] + 1]);
});

test("phone and tablet layouts keep navigation, details and Reviewer actions accessible", async ({ open }) => {
  const a = await open("CREATOR_A", true);
  await fits(a);
  await button(a, "Open navigation").click();
  await expect(dialog(a).getByRole("navigation")).toBeVisible();
  await button(a, "Close navigation").click();
  const created = await draft(a);
  await expect(button(a, "Submit for review")).toBeInViewport();
  const submitted = await act(a, created, "submit");
  const reviewer = await open("REVIEWER", true);
  await fits(reviewer);
  const before = await metrics(reviewer);
  expect(before).toHaveLength(3);
  await find(reviewer, submitted);
  await expect(button(reviewer, "Approve")).toBeInViewport();
  await expect(button(reviewer, "Reject")).toBeInViewport();
  await act(reviewer, submitted, "approve");
  expect(await metrics(reviewer)).toEqual([before[0] - 1, before[1] + 1, before[2]]);
  await reviewer.setViewportSize({ width: 820, height: 1024 });
  await fits(reviewer);
  await button(reviewer, "Open navigation").click();
  await button(reviewer, "Decision history").click();
  await find(reviewer, submitted);
  await expect(button(reviewer, "Close details")).toBeVisible();
});

test("one real OpenAI suggestion remains editable before saving and persists on reload @paid", async ({ open }) => {
  const a = await open("CREATOR_A");
  const key = unique();
  await button(a, "New request").click();
  await a.getByText("Draft with AI", { exact: true }).click();
  await a.getByLabel("What do you need?").fill("Please provide a second monitor for reviewing spreadsheets. Synthetic test " + key);
  const result = await clickPost(a, "Generate suggestion", "/api/drafts/extract", 200);
  const { data } = await result.json();
  expect(Object.keys(data).sort()).toEqual(["description", "title"]);
  expect(data.title.trim().length).toBeGreaterThan(0);
  expect(data.description.trim().length).toBeGreaterThan(0);
  const title = dialog(a).getByLabel("Title", { exact: true });
  const description = dialog(a).getByLabel("Description", { exact: true });
  await expect(title).toHaveValue("");
  await button(a, "Use suggestion").click();
  for (const field of [title, description]) {
    await expect(field).toBeVisible();
    await expect(field).toBeEditable();
  }
  await expect(title).toHaveValue(data.title);
  await expect(description).toHaveValue(data.description);
  const edited = key + " " + Array.from<string>(data.title).slice(0, 90).join("").trim();
  await title.fill(edited);
  const saved = await save(a, edited);
  await a.reload();
  await find(a, saved);
  await expect(dialog(a).getByText(data.description, { exact: true })).toBeVisible();
  await expect(button(a, "Submit for review")).toBeVisible();
});
