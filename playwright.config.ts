import { defineConfig, devices } from "@playwright/test";

/**
 * Browser-level E2E (Phase A). Runs against a PRODUCTION build served by
 * scripts/browser-server.ts with an isolated temporary database and upload
 * directory — never against real customer/production data.
 */
export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:3212",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run test:browser:server",
    url: "http://127.0.0.1:3212/",
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    {
      name: "desktop-rtl",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "mobile-rtl",
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
