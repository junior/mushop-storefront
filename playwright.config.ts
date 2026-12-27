import { defineConfig, devices } from '@playwright/test';

const browsers = {
  chromium: 'Desktop Chrome',
  firefox: 'Desktop Firefox',
  webkit: 'Desktop Safari',
  phone: 'iPhone 15',
};

// The tests need a running shop: the API with these pages behind it. SHOP is its address.
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // A slow machine needs its time for a new customer, because the API is slow with passwords on purpose.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: process.env.SHOP ?? 'http://localhost:8080',
    trace: 'retain-on-failure',
    // Firefox offers what earlier tests have typed. Its list can open over the next button, and takes the click then.
    launchOptions: { firefoxUserPrefs: { 'browser.formfill.enable': false } },
  },
  projects: [
    // What needs no browser. The tests of the server are for the image: "npm start" is another one, with tests of its own.
    { name: 'server', testMatch: /(server|start|talk)\.spec\.ts/ },
    ...Object.entries(browsers).map(([name, device]) => ({
      name,
      testIgnore: /(server|start|talk)\.spec\.ts/,
      use: devices[device],
    })),
  ],
});
