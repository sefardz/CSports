import fs from 'fs';
import { chromium, defineConfig, devices, firefox, webkit } from '@playwright/test';

const baseURL = process.env['E2E_BASE_URL'] || 'http://127.0.0.1:3000';

const fallbackChromiumPaths = [
  process.env['PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'],
  chromium.executablePath(),
  '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
].filter((p): p is string => Boolean(p));

const resolvedChromiumPath = fallbackChromiumPaths.find((p) => fs.existsSync(p));
const hasFirefox = fs.existsSync(firefox.executablePath());
const hasWebkit = fs.existsSync(webkit.executablePath());

const chromiumLaunchOptions = resolvedChromiumPath
  ? { executablePath: resolvedChromiumPath }
  : undefined;

const projects = [
  {
    name: 'Desktop Chrome',
    use: {
      ...devices['Desktop Chrome'],
      launchOptions: chromiumLaunchOptions,
    },
  },
  ...(hasFirefox
    ? [
        {
          name: 'Desktop Firefox',
          use: { ...devices['Desktop Firefox'] },
        },
      ]
    : []),
  ...(hasWebkit
    ? [
        {
          name: 'Desktop WebKit',
          use: { ...devices['Desktop Safari'] },
        },
      ]
    : []),
  {
    name: 'Mobile Chrome',
    use: {
      ...devices['Pixel 5'],
      launchOptions: chromiumLaunchOptions,
    },
  },
  hasWebkit
    ? {
        name: 'Mobile Safari',
        use: { ...devices['iPhone 13'] },
      }
    : {
        name: 'Mobile iPhone 13 Viewport',
        use: {
          ...devices['iPhone 13'],
          defaultBrowserType: 'chromium' as const,
          launchOptions: chromiumLaunchOptions,
        },
      },
];

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,
  workers: 1,
  timeout: 35_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
  },
  projects,
});
