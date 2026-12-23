import { expect, test, type Page } from '@playwright/test';

// DirectKit's own values, from its src/app.css
const colors = {
	light: { bg: 'rgb(255, 255, 255)', text: 'rgb(29, 29, 31)', primary: '#0071e3' },
	dark: { bg: 'rgb(0, 0, 0)', text: 'rgb(245, 245, 247)', primary: '#2997ff' }
};

/** Collects console errors, which is where the browser reports anything the security policy blocks. */
function watchErrors(page: Page) {
	const errors: string[] = [];
	page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
	page.on('pageerror', (error) => errors.push(error.message));
	return errors;
}

for (const theme of ['light', 'dark'] as const) {
	test(`${theme} theme uses DirectKit's colors and survives a reload`, async ({ page }) => {
		const errors = watchErrors(page);
		await page.goto('/');
		const button = page.getByRole('button', { name: theme === 'light' ? 'Light' : 'Dark' });
		await button.click();
		await page.reload();

		await expect(button).toHaveAttribute('aria-pressed', 'true');
		const body = page.locator('body');
		await expect(body).toHaveCSS('background-color', colors[theme].bg);
		await expect(body).toHaveCSS('color', colors[theme].text);
		const primary = await page.evaluate(() =>
			getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim()
		);
		expect(primary).toBe(colors[theme].primary);
		expect(errors).toEqual([]);
	});
}

test('system follows the device while the page is open', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/');
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	await page.emulateMedia({ colorScheme: 'dark' });
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('the theme is set before the page is drawn', async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem('theme', 'dark');
		// Note the theme at the moment the body first appears
		new MutationObserver((_, observer) => {
			if (!document.body) return;
			observer.disconnect();
			(window as { themeAtBody?: string }).themeAtBody = document.documentElement.dataset.theme;
		}).observe(document, { childList: true, subtree: true });
	});
	// The app's own scripts never arrive, so only theme.js can have set it
	await page.route('**/_app/**/*.js', (route) => route.abort());
	await page.goto('/');
	const themeAtBody = await page.evaluate(() => (window as { themeAtBody?: string }).themeAtBody);
	expect(themeAtBody).toBe('dark');
});

test('theme buttons still work when storage is blocked', async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(window, 'localStorage', {
			get() {
				throw new DOMException('blocked', 'SecurityError');
			}
		});
	});
	const errors = watchErrors(page);
	await page.goto('/');
	await page.getByRole('button', { name: 'Dark' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	expect(errors).toEqual([]);
});

test('fits a 320 px wide phone', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await page.goto('/');
	const width = await page.evaluate(() => document.documentElement.scrollWidth);
	expect(width).toBe(320);
	const bar = await page.locator('header').boundingBox();
	expect(bar?.height).toBeLessThanOrEqual(64);
});
