import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3219";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/auth.setup.ts",
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 100_000,
  expect: { timeout: 12_000 },
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  outputDir: "test-results",
  use: {
    baseURL, browserName: "chromium", viewport: { width: 1440, height: 960 },
    trace: "off", screenshot: "off", video: "off",
    actionTimeout: 15_000, navigationTimeout: 45_000,
  },
  webServer: {
    command: "node e2e/serve.mjs",
    url: baseURL + "/sign-in",
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
