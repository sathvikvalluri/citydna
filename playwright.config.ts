import { defineConfig, devices } from "@playwright/test";

const executablePath = process.env.CHROME_PATH;
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  use: { baseURL: "http://localhost:4174", launchOptions: executablePath ? { executablePath } : {} },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: { command: "python3 -m http.server 4174 -d out", port: 4174, reuseExistingServer: false },
});
