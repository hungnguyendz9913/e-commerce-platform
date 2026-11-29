import { defineConfig, devices } from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';

const reportDirectory = './test-output/playwright';
const chromiumExecutable = process.env['PLAYWRIGHT_CHROMIUM_EXECUTABLE'];
const baseURL = process.env['BASE_URL'] ?? 'http://localhost:3000';
const { hostname, protocol } = new URL(baseURL);
const usesLocalTls = protocol === 'https:' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname);

export default defineConfig({
  ...nxE2EPreset(__filename, { testDir: './src' }),
  retries: 0,
  workers: 2,
  outputDir: `${reportDirectory}/output`,
  reporter: [
    ['list'],
    ['html', { outputFolder: `${reportDirectory}/report`, open: 'never' }],
    ['junit', { outputFile: `${reportDirectory}/junit.xml` }],
  ],
  use: {
    baseURL,
    ignoreHTTPSErrors: usesLocalTls,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: chromiumExecutable ? { executablePath: chromiumExecutable } : {},
      },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],
});
