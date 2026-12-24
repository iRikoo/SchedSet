import { expect, test, type Locator, type Page } from '@playwright/test';
import { addClass } from './helpers.ts';

const ETHICS = { code: 'GE 5', days: ['Monday'], start: '09:00', end: '10:00' };

const css = (el: Locator, name: string) =>
	el.evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), name);

/** What a color set in the styles comes out as */
const color = (page: Page, value: string) =>
	page.evaluate((value) => {
		const el = document.body.appendChild(document.createElement('i'));
		el.style.color = value;
		const seen = getComputedStyle(el).color;
		el.remove();
		return seen;
	}, value);

/** Words that reach past the side of the option or button they are on */
const spilled = (page: Page) =>
	page.evaluate(() =>
		[...document.querySelectorAll('main label > span, main button, header button')]
			.filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0)
			.map((el) => el.textContent?.trim())
	);

for (const width of [320, 390]) {
	test(`text at twice the size fits a ${width} px wide phone`, async ({ page }) => {
		await page.setViewportSize({ width, height: 800 });
		await page.goto('/');
		await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
		const wide = () => page.evaluate(() => document.documentElement.scrollWidth);

		await expect(page.getByRole('button', { name: 'Add class' })).toBeVisible();
		expect(await wide()).toBe(width);
		expect(await spilled(page)).toEqual([]);

		await addClass(page, ETHICS);
		expect(await wide()).toBe(width);
		expect(await spilled(page)).toEqual([]);

		await page.getByRole('button', { name: 'Confirm and continue' }).click();
		await expect(page.getByRole('button', { name: 'Download: Phone wallpaper' })).toBeVisible();
		expect(await wide()).toBe(width);
		expect(await spilled(page)).toEqual([]);
	});
}

test('options that are stacked for large text can still be picked', async ({ page }) => {
	await page.goto('/');
	await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
	const colorful = page.getByRole('radio', { name: 'Colorful' });
	await colorful.check();
	const option = page.locator('label', { has: colorful });
	const other = page.locator('label', { has: page.getByRole('radio', { name: 'Minimal' }) });
	const [one, two] = [(await other.boundingBox())!, (await option.boundingBox())!];
	expect(two.x).toBe(one.x);
	expect(two.y).toBeGreaterThan(one.y);
	const thumb = page.locator('fieldset', { has: colorful }).locator('.slide-thumb');
	// The pill is behind the picked option, not beside it
	await expect
		.poll(async () => {
			const [a, b] = [await option.boundingBox(), await thumb.boundingBox()];
			return Math.abs(a!.y - b!.y) + Math.abs(a!.x - b!.x) + Math.abs(a!.height - b!.height);
		})
		.toBeLessThan(3);
});

test('main buttons are set larger than the others', async ({ page }) => {
	await page.goto('/');
	const main = page.getByRole('button', { name: 'Find my classes' });
	expect(await css(main, 'font-size')).toBe('17px');
	expect(await css(page.getByRole('button', { name: 'Add class' }), 'font-size')).toBe('16px');
});

for (const theme of ['light', 'dark'] as const) {
	test(`deleting is red but never the button that stands out, in ${theme}`, async ({ page }) => {
		await page.emulateMedia({ colorScheme: theme });
		await page.goto('/');
		await addClass(page, ETHICS);
		const red = await color(page, 'var(--danger-text)');
		expect(red).not.toBe(await color(page, 'var(--text)'));

		await page.getByRole('button', { name: 'Delete all classes' }).click();
		const plain = page.getByRole('button', { name: 'Keep them' });
		const remove = page.getByRole('button', { name: 'Delete all', exact: true });
		await expect(remove).toHaveCSS('color', red);
		expect(await css(remove, 'background-color')).toBe(await css(plain, 'background-color'));
		await plain.click();

		await page.getByRole('button', { name: 'Add from text or photo' }).click();
		await page.getByLabel('Paste your schedule').fill('IT 301 Networking TTh 1:00-2:30 PM R204');
		await page.getByRole('button', { name: 'Find my classes' }).click();
		const replace = page.getByRole('button', { name: 'Replace' });
		await expect(replace).toHaveCSS('color', red);
		await expect(replace).not.toHaveClass(/d-btn-primary/);
	});

	test(`more contrast is there for those who ask, in ${theme}`, async ({ page }) => {
		await page.emulateMedia({ colorScheme: theme });
		await page.goto('/');
		const look = async () => [
			await color(page, 'var(--text-muted)'),
			await color(page, 'var(--line)'),
			await color(page, 'var(--warning-text)'),
			await color(page, 'var(--color-primary)')
		];
		const usual = await look();
		await page.emulateMedia({ contrast: 'more' });
		const strong = await look();
		for (const [i, value] of strong.entries()) expect(value).not.toBe(usual[i]);
		await expect(page.locator('header .thumb')).toHaveCSS('border-top-width', '1px');

		// The guide's goal for small text
		const ratio = await page.evaluate(() => {
			const paint = document.createElement('canvas').getContext('2d')!;
			const light = (value: string) => {
				paint.fillStyle = value;
				paint.fillRect(0, 0, 1, 1);
				const [r, g, b] = [...paint.getImageData(0, 0, 1, 1).data]
					.slice(0, 3)
					.map((v) => v / 255)
					.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
				return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
			};
			const style = getComputedStyle(document.documentElement);
			const of = (name: string) => light(style.getPropertyValue(name));
			return ['--text-muted', '--warning-text', '--danger-text'].flatMap((name) =>
				['--bg', '--bg-elevated'].map((under) => {
					const [a, b] = [of(name), of(under)];
					return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
				})
			);
		});
		expect(Math.min(...ratio)).toBeGreaterThanOrEqual(7);
	});
}

test('the top bar is solid for those who want less see-through', async ({ page }) => {
	await page.goto('/');
	const bar = page.locator('header');
	expect(await css(bar, 'backdrop-filter')).toContain('blur');
	const devtools = await page.context().newCDPSession(page);
	await devtools.send('Emulation.setEmulatedMedia', {
		features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }]
	});
	expect(await css(bar, 'backdrop-filter')).toBe('none');
	expect(await css(bar, 'background-color')).toBe(
		await css(page.locator('body'), 'background-color')
	);
});

test('the current step does not look like something to press', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('button', { name: 'Add class' })).toBeVisible();
	const number = page.locator('[aria-current="step"] .number');
	await expect(number).toHaveCSS('background-color', await color(page, 'var(--text)'));
	await expect(number).toHaveCSS('color', await color(page, 'var(--bg)'));
});

test('buttons side by side are 12 px apart', async ({ page }) => {
	await page.goto('/');
	const find = await page.getByRole('button', { name: 'Find my classes' }).boundingBox();
	const upload = await page.locator('label', { hasText: 'Upload a photo' }).boundingBox();
	expect(Math.round(upload!.x - find!.x - find!.width)).toBe(12);
});

test('links in the top bar and footer are easy to hit', async ({ page }) => {
	await page.goto('/');
	const links = page.locator('header a, footer a');
	await expect(links).toHaveCount(3);
	for (const link of await links.all()) {
		expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
	}
});

test('a button shows that its file is being made', async ({ page }) => {
	// The PDF never gets done, because the part that makes it never arrives
	await page.goto('/');
	await addClass(page, ETHICS);
	await page.getByRole('button', { name: 'Confirm and continue' }).click();
	await page.route('**/app/**/*.js', () => {});
	await page.getByRole('button', { name: 'Create PDF' }).click();
	const button = page.getByRole('button', { name: 'Making it: A4 page to print' });
	await expect(button.locator('.spinner')).toBeVisible();
	await expect(button).toHaveCSS('color', await color(page, 'var(--text)'));
});
