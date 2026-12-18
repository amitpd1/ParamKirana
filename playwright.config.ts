import { defineConfig, devices } from '@playwright/test';

const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3000);
const API_PORT = Number(process.env.E2E_API_PORT ?? 4000);
const WEB_URL = process.env.E2E_WEB_URL ?? `http://localhost:${WEB_PORT}`;
const EXTERNAL_API_URL = process.env.E2E_API_URL;
const USE_EXTERNAL_SERVERS = Boolean(EXTERNAL_API_URL && process.env.E2E_WEB_URL);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: {
    timeout: 20_000,
  },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    acceptDownloads: true,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 412, height: 915 },
      },
    },
  ],
  webServer: USE_EXTERNAL_SERVERS
    ? undefined
    : [
        ...(EXTERNAL_API_URL
          ? []
          : [
              {
                command: 'node tests/e2e/support/e2e-api-harness.mjs',
                url: `http://localhost:${API_PORT}/health`,
                reuseExistingServer: !process.env.CI,
                timeout: 30_000,
                env: {
                  ...process.env,
                  PORT: String(API_PORT),
                  CORS_ORIGIN: WEB_URL,
                },
              },
            ]),
        {
          command: `pnpm --filter @paramkirana/web exec next start -H localhost -p ${WEB_PORT}`,
          url: WEB_URL,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
          env: {
            ...process.env,
            API_BASE_URL: EXTERNAL_API_URL ?? `http://localhost:${API_PORT}`,
            NEXT_PUBLIC_API_URL: EXTERNAL_API_URL ?? `http://localhost:${API_PORT}`,
            NEXT_PUBLIC_SOCKET_URL: EXTERNAL_API_URL ?? `http://localhost:${API_PORT}`,
            APP_BASE_URL: WEB_URL,
          },
        },
      ],
});
