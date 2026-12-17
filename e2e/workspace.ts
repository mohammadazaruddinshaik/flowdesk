import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import type { Request as Item, RequestAction, RequestStatus } from "../src/domain/workflow";

type Profile = "CREATOR_A" | "CREATOR_B" | "REVIEWER" | "LOGOUT";
type Open = (profile: Profile, mobile?: boolean) => Promise<Page>;

export const test = base.extend<{ open: Open }>({
  open: async ({ browser, baseURL }, provide) => {
    const sessions = process.env.FLOWDESK_SESSION_DIR;
    if (!sessions) throw new Error("Live login setup did not complete.");
    const contexts: BrowserContext[] = [];
    try {
      await provide(async (profile, mobile = false) => {
        const context = await browser.newContext({
          baseURL, storageState: join(sessions, profile + ".json"),
          viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
          isMobile: mobile, hasTouch: mobile,
        });
        contexts.push(context);
        const page = await context.newPage();
        await page.goto("/");
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(profile === "REVIEWER" ? "Review queue" : "My requests");
        return page;
      });
    } finally {
      await Promise.all(contexts.map(context => context.close()));
    }
  },
});

export { expect };
export const unique = () => "FD-E2E-" + randomUUID();
export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const dialog = (page: Page) => page.getByRole("dialog");
export const search = (page: Page, text: string) => page.getByLabel("Search requests").fill(text);
export const row = (page: Page, title: string) => page.getByRole("listitem").filter({ has: page.getByText(title, { exact: true }) });

export async function clickPost(page: Page, label: string, path: string, expected: number) {
  const result = page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === path);
  const [response] = await Promise.all([result, button(page, label).click()]);
  expect(response.status(), label + " HTTP status").toBe(expected);
  return response;
}

export async function save(page: Page, title: string) {
  const response = await clickPost(page, "Save draft", "/api/requests", 201);
  const item: Item = (await response.json()).data;
  expect(item).toMatchObject({ title, status: "DRAFT", version: 1 });
  expect(item.id).toMatch(/^[a-f0-9-]{36}$/);
  await expect(dialog(page).getByRole("heading", { name: title, exact: true })).toBeVisible();
  return item;
}

export async function draft(page: Page, title = unique(), description = "Synthetic acceptance check") {
  await button(page, "New request").click();
  await dialog(page).getByLabel("Title", { exact: true }).fill(title);
  await dialog(page).getByLabel("Description", { exact: true }).fill(description);
  return save(page, title);
}

export async function act(page: Page, item: Item, action: RequestAction) {
  const labels = {
    submit: ["Submit for review", "SUBMITTED"], cancel: ["Confirm cancellation", "CANCELLED"],
    approve: ["Confirm approval", "APPROVED"], reject: ["Confirm rejection", "REJECTED"],
  } as const;
  if (action !== "submit") {
    const name = { approve: "Approve", reject: "Reject", cancel: "Cancel request" }[action];
    await button(page, name).click();
    await expect(dialog(page).getByRole("alert")).toContainText("final");
    await checkItem(page, item, item.status, item.version);
  }
  const [label, status] = labels[action];
  const response = await clickPost(page, label, "/api/requests/" + item.id + "/transitions", 200);
  expect(response.request().postDataJSON()).toEqual({ action, expectedVersion: item.version });
  const updated: Item = (await response.json()).data;
  expect(updated).toMatchObject({ id: item.id, version: item.version + 1, status });
  await expect(dialog(page)).toHaveCount(0);
  return updated;
}

// Run negative and racing requests with the page's real cookie jar and browser Origin.
export async function request(page: Page, path: string, payload?: unknown) {
  return page.evaluate(async ({ path, payload }) => {
    const response = await fetch("/api/requests" + path, payload === undefined
      ? { cache: "no-store" }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const json = await response.json();
    return { http: response.status, code: json.error?.code, status: json.data?.status, version: json.data?.version };
  }, { path, payload });
}

export function transition(page: Page, item: Item, action: RequestAction, expectedVersion = item.version) {
  return request(page, "/" + item.id + "/transitions", { action, expectedVersion });
}

export async function checkItem(page: Page, item: Item, status: RequestStatus, version: number) {
  expect(await request(page, "/" + item.id)).toMatchObject({ http: 200, status, version });
}

export async function find(page: Page, item: Item) {
  await search(page, item.title);
  await expect(row(page, item.title)).toHaveCount(1);
  await row(page, item.title).getByRole("button").click();
  await expect(dialog(page).getByRole("heading", { name: item.title, exact: true })).toBeVisible();
}

export async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByLabel("Filter status")).toBeVisible();
  await expect(page.getByLabel("Search requests")).toBeVisible();
}
