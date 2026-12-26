import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  timeout: 60000,
  workers: 1,
  use: {
    actionTimeout: 6000,
    baseURL:
      process.env.APP_URL ||
      `http://localhost:${process.env.WEB_PORT || "3000"}`,
    browserName: "chromium",
    viewport: { width: 1440, height: 900 },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
    screenshot: "only-on-failure",
  },
});
