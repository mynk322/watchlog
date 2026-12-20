import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  outputDir: process.env.POLL_ARTIFACT_DIR ? `${process.env.POLL_ARTIFACT_DIR}/playwright` : undefined,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL: process.env.POLL_BASE_URL ?? "http://localhost:3102",
    channel: "chrome",
    launchOptions: { executablePath: process.env.POLL_CHROME_PATH },
  },
});
