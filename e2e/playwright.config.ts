import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests: the built app, served by FastAPI on a throwaway database,
 * driven in Chromium at phone and desktop width. They check what people see,
 * by role and text, so they keep passing when the code behind a screen changes.
 * Run with `make e2e` (it builds the frontend first).
 */
const PORT = 8765;
const DB = "../backend/e2e.db";

export default defineConfig({
  testDir: "tests",
  // One server and one database, so tests run one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  globalSetup: "./seed.ts",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // The service worker caches the app; the offline tests need requests to reach the page's routes.
    serviceWorkers: "block",
    trace: "off",
  },
  projects: [
    { name: "phone", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    // A fresh database every run. LEDGER_DEV_LOGIN_AS signs everyone in as an admin.
    command: `rm -f ${DB} && cd ../backend && LEDGER_DATABASE_URL=sqlite:///./e2e.db LEDGER_DEV_LOGIN_AS=e2e uv run --locked uvicorn app.main:app --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
