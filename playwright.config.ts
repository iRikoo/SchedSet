import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4173';

// Runs against the production build, because the security policy only fully applies there.
export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.ts',
	fullyParallel: true,
	timeout: 15_000,
	use: { baseURL: url },
	projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }],
	webServer: {
		command: 'npm run build && npm run preview',
		url,
		reuseExistingServer: false
	}
});
