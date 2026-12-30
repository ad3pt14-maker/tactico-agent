import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;

export default defineConfig({
    testDir: './tests/e2e',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? 'line' : 'list',
    use: {
        baseURL: `http://localhost:${PORT}`,
        trace: 'on-first-retry'
    },
    // The real web app with a scripted AI, so tests need no API key.
    webServer: {
        command: 'node tests/e2e/server.js',
        env: { PORT: String(PORT) },
        url: `http://localhost:${PORT}/api/health`,
        reuseExistingServer: false
    },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]
});
