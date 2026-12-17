// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Workspace } from "./workspace";
import type { Request } from "@/domain/workflow";

vi.mock("@/app/actions", () => ({ signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

const row: Request = {
  id: crypto.randomUUID(), createdBy: "a", title: "Second monitor", description: "Engineering workstation",
  version: 2, status: "SUBMITTED", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z",
};
function mount(reviewer = false, rows = [row]) {
  render(<Workspace account="Test" actor={{ id: reviewer ? "r" : "a", role: reviewer ? "REVIEWER" : "CREATOR" }}
    initial={rows} ai/>);
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const input = (name: RegExp, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("searches descriptions and combines search with status filters", () => {
  mount();
  input(/Search requests/, "WORKSTATION");
  expect(screen.getByText(row.title)).toBeTruthy();
  input(/Filter status/, "DRAFT");
  expect(screen.queryByText(row.title)).toBeNull();
  click("Reset filters");
  expect(screen.getByText(row.title)).toBeTruthy();
});

it.each(["approve", "reject"])("requires confirmation to %s and sends the displayed version", async action => {
  mount(true);
  expect(screen.queryByText("New request")).toBeNull();
  fireEvent.click(screen.getByText(row.title));
  click(action === "approve" ? "Approve" : "Reject");
  expect(fetch).not.toHaveBeenCalled();
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ data: {
    ...row, status: action === "approve" ? "APPROVED" : "REJECTED", version: 3,
  } }));
  click(action === "approve" ? "Confirm approval" : "Confirm rejection");
  await screen.findByText("Your queue is clear");
  expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body))).toEqual({ action, expectedVersion: 2 });
  click("Decision history");
  expect(screen.getByText(row.title)).toBeTruthy();
});

it("keeps manual values after AI failure and submits a saved draft separately", async () => {
  mount(false, []);
  click("New request");
  input(/^Title/, row.title);
  input(/^Description/, row.description);
  fireEvent.click(screen.getByText("Draft with AI"));
  input(/What do you need/, "Notes");
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: { message: "Offline" } }, { status: 503 }));
  click("Generate suggestion");
  await screen.findByText("Offline");
  expect(screen.getByDisplayValue(row.title)).toBeTruthy();
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ data: { ...row, status: "DRAFT", version: 1 } }));
  click("Save draft");
  await screen.findByText("Submit for review");
  expect(within(screen.getByRole("dialog")).getByText(row.description)).toBeTruthy();
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ data: row }));
  click("Submit for review");
  await screen.findByText("Request submitted.");
  expect(JSON.parse(String(vi.mocked(fetch).mock.calls[2][1]?.body))).toEqual({ action: "submit", expectedVersion: 1 });
});

it("refreshes after a conflict without replaying the decision", async () => {
  mount(true);
  fireEvent.click(screen.getByText(row.title));
  click("Reject");
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: { message: "Stale" } }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ data: { items: [] } }));
  click("Confirm rejection");
  await screen.findByText("Your queue is clear");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("previews AI output without replacing inputs or saving automatically", async () => {
  mount(false, []);
  click("New request");
  input(/^Title/, "Manual title");
  fireEvent.click(screen.getByText("Draft with AI"));
  input(/What do you need/, "Notes");
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ data: { title: row.title, description: row.description } }));
  click("Generate suggestion");
  await screen.findByText(row.title);
  expect(screen.getByDisplayValue("Manual title")).toBeTruthy();
  click("Replace form with suggestion");
  expect(screen.getByDisplayValue(row.title)).toBeTruthy();
  input(/^Title/, "Edited title");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(screen.getByDisplayValue("Edited title")).toBeTruthy();
});

it("confirms cancellation and removes actions once the request is final", async () => {
  mount();
  fireEvent.click(screen.getByText(row.title));
  click("Cancel request");
  expect(fetch).not.toHaveBeenCalled();
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ data: { ...row, version: 3, status: "CANCELLED" } }));
  click("Confirm cancellation");
  await screen.findByText("Request cancelled.");
  fireEvent.click(screen.getByText(row.title));
  expect(screen.queryByText("Cancel request")).toBeNull();
  expect(screen.getByText("Close details")).toBeTruthy();
});

it("gives the draft dialog distinct accessible close controls without saving", () => {
  mount(false, []);
  click("New request");
  click("Close");
  expect(screen.queryByRole("dialog")).toBeNull();
  click("New request");
  click("Close dialog");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it("keeps exact labels and editable values for both fields after Use suggestion", async () => {
  mount(false, []);
  click("New request");
  fireEvent.click(screen.getByText("Draft with AI"));
  input(/What do you need/, "I need a monitor for spreadsheets.");
  const generated = { title: "Monitor request", description: "Review spreadsheets.\nCompare reports." };
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ data: generated }));
  click("Generate suggestion");
  await screen.findByText("Use suggestion");
  click("Use suggestion");

  const form = within(screen.getByRole("dialog"));
  for (const [name, value] of [["Title", generated.title], ["Description", generated.description]]) {
    const field = form.getByRole<HTMLInputElement | HTMLTextAreaElement>("textbox", { name });
    // Playwright's exact getByLabel reads the entire associated label's text.
    expect(field.labels?.[0].textContent?.trim()).toBe(name);
    expect(field.value).toBe(value);
    expect(field.disabled || field.readOnly).toBe(false);
    fireEvent.change(field, { target: { value: value + " edited" } });
    expect(field.value).toBe(value + " edited");
  }
  expect(fetch).toHaveBeenCalledTimes(1);
});
