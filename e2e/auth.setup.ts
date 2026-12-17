import { chromium, type FullConfig } from "@playwright/test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";

// Keep credential entry outside recorded test steps, screenshots and HTML reports.
export default async function setup(config: FullConfig) {
  const secrets = parseEnv(readFileSync(".env.e2e.local", "utf8"));
  const profiles = ["CREATOR_A", "CREATOR_B", "REVIEWER", "LOGOUT"] as const;
  const emails = new Set<string>();
  for (const name of profiles.slice(0, 3)) {
    const email = secrets["E2E_" + name + "_EMAIL"];
    if (!email || !secrets["E2E_" + name + "_PASSWORD"]) throw new Error("Missing E2E login for " + name);
    emails.add(email.toLowerCase().trim());
  }
  if (emails.size !== 3) throw new Error("Three distinct assessment accounts are required.");

  const { baseURL, headless } = config.projects[0].use;
  if (baseURL !== "http://127.0.0.1:3219") throw new Error("Unexpected E2E origin.");
  const browser = await chromium.launch({ headless });
  const dir = mkdtempSync(join(tmpdir(), "flowdesk-sessions-"));
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  try {
    for (const profile of profiles) {
      const name = profile === "LOGOUT" ? "CREATOR_A" : profile;
      const page = await browser.newPage({ baseURL });
      page.setDefaultTimeout(45_000);
      try {
        await page.goto("/sign-in");
        await page.getByLabel("Email address").waitFor();
        if (page.url() !== baseURL + "/sign-in") {
          throw new Error("Live sign-in unavailable");
        }
        await page.getByLabel("Email address").fill(secrets["E2E_" + name + "_EMAIL"]!);
        await page.getByLabel("Password").fill(secrets["E2E_" + name + "_PASSWORD"]!);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await page.getByRole("heading", { level: 1, name: name === "REVIEWER" ? "Review queue" : "My requests" }).waitFor();
        const state = await page.context().storageState();
        writeFileSync(join(dir, profile + ".json"), JSON.stringify(state), { mode: 0o600 });
      } catch {
        throw new Error("Live UI sign-in or role check failed for " + profile + ". Check account provisioning and server connectivity.");
      } finally {
        await page.context().close();
      }
    }
    process.env.FLOWDESK_SESSION_DIR = dir;
    return cleanup;
  } catch (error) {
    cleanup();
    throw error;
  } finally {
    await browser.close();
  }
}
