import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:3100", trace: "retain-on-failure" },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 960 },
      },
    },
    {
      name: "mobile",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: {
    command:
      "node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100",
    reuseExistingServer: false,
    env: {
      MATBA3TY_DEMO: "true",
      MATBA3TY_TEST_RUN: String(Date.now()),
      SITE_URL: "http://127.0.0.1:3100",
      NEXT_PUBLIC_GTM_ID: "GTM-FAKE123",
      NEXT_PUBLIC_GA4_ID: "G-FAKE12345",
      NEXT_PUBLIC_META_PIXEL_ID: "123456789012345",
    },
    timeout: 120000,
  },
});
