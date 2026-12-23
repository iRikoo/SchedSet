import { devices, expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { twelveSubjects } from '../src/lib/schedule/fixtures.ts';
import type { Meeting } from '../src/lib/schedule/types.ts';
import { addClass, watchErrors } from './helpers.ts';

const one = { code: 'IT 301', days: ['Monday'], start: '10:00', end: '11:00' };

const confirm = (page: Page) => page.getByRole('button', { name: 'Confirm schedule' });
const wallpaper = (page: Page) => page.getByRole('button', { name: 'Download: Phone wallpaper' });
const FONT_WARNING = 'The letters may look different';

/** Opens the page with these classes already saved on the device */
async function openWith(page: Page, meetings: Meeting[], more: object = {}) {
	const state = {
		version: 1,
		meetings,
		colors: {},
		style: 'minimal',
		label: '',
		unreadCount: 0,
		confirmedKey: null,
		...more
	};
	await page.addInitScript((text) => {
		if (!localStorage.getItem('schedule.v1')) localStorage.setItem('schedule.v1', text);
	}, JSON.stringify(state));
	await page.goto('/');
}

async function saveWith(page: Page, name: string) {
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('button', { name }).click()
	]);
	return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

/** Width and height, from the start of a PNG */
const sizeOf = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

/** The colors of a saved picture along one row or column */
const colorsIn = (page: Page, png: Buffer, box: [number, number, number, number]) =>
	page.evaluate(
		async ([data, x, y, w, h]) => {
			const image = new Image();
			image.src = `data:image/png;base64,${data}`;
			await image.decode();
			const canvas = document.createElement('canvas');
			canvas.width = image.width;
			canvas.height = image.height;
			const context = canvas.getContext('2d')!;
			context.drawImage(image, 0, 0);
			const pixels = context.getImageData(x, y, w, h).data;
			const found = new Set<string>();
			for (let i = 0; i < pixels.length; i += 4) found.add(pixels.slice(i, i + 4).join());
			return [...found];
		},
		[png.toString('base64'), ...box] as const
	);

test('saving stays locked until the schedule is confirmed, and again after a change', async ({
	page
}) => {
	const errors = watchErrors(page);
	await page.goto('/');
	await expect(page.getByText('Add your classes and confirm them first.')).toBeVisible();
	await expect(confirm(page)).toHaveCount(0);
	await addClass(page, one);
	await expect(wallpaper(page)).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Make PDF' })).toBeDisabled();

	await confirm(page).click();
	await expect(page.getByText('Confirmed.')).toBeVisible();
	await expect(wallpaper(page)).toBeEnabled();
	await page.getByRole('button', { name: 'Go to save' }).click();
	await expect(page.getByRole('heading', { name: 'Save' })).toBeInViewport();

	// The look can change freely
	await page.getByLabel('Colorful').check();
	await page.getByLabel('Large').check();
	await expect(wallpaper(page)).toBeEnabled();

	await page.getByLabel('Room').fill('R204');
	await page.keyboard.press('Tab');
	await expect(confirm(page)).toBeVisible();
	await expect(page.getByRole('button', { name: /: Phone wallpaper/ })).toBeDisabled();
	await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
	await expect(wallpaper(page)).toBeEnabled();
	expect(errors).toEqual([]);
});

test('Confirm says what to fix, and moves there when pressed too early', async ({ page }) => {
	await page.goto('/');
	await addClass(page, { ...one, end: '09:00' });
	// The button is marked as disabled but still takes a press, which Playwright has to be told
	await confirm(page).click({ force: true });
	const list = page.getByRole('list', { name: 'What to fix' });
	await expect(list).toBeFocused();
	await expect(list).toContainText('IT 301: Ends before it starts');
	await expect(confirm(page)).toBeVisible();
});

test('a class with no code is named by its place in the list', async ({ page }) => {
	await page.goto('/');
	await addClass(page, one);
	await page.getByRole('button', { name: 'Add class' }).click();
	const list = page.getByRole('list', { name: 'What to fix' });
	await expect(list).toContainText('Class 2: Needs a subject code');
});

test('files are still made when the browser refuses to decode ahead', async ({ page }) => {
	await page.addInitScript(() => {
		HTMLImageElement.prototype.decode = () =>
			Promise.reject(new DOMException('no', 'EncodingError'));
	});
	await openWith(page, twelveSubjects);
	await confirm(page).click();
	await expect(wallpaper(page)).toHaveAttribute('aria-disabled', 'false');
	await expect(page.getByText(FONT_WARNING)).toHaveCount(0);
});

test('one press confirms, right after typing the last field', async ({ page }) => {
	await page.goto('/');
	await addClass(page, { ...one, code: '' });
	await page.getByLabel('Subject code').fill('IT 301');
	await confirm(page).scrollIntoViewIfNeeded();
	const box = (await confirm(page).boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.waitForTimeout(100);
	await page.mouse.up();
	await expect(page.getByText('Confirmed.')).toBeVisible();
});

test('the wallpaper has the picked size, keeps the clock clear and uses the right font', async ({
	page
}) => {
	const errors = watchErrors(page);
	await openWith(page, twelveSubjects, { style: 'dark', label: '1st Semester' });
	await confirm(page).click();
	await page.getByRole('radio', { name: 'iPhone' }).check();
	await expect(page.getByText('PNG picture, 1290 × 2796 pixels')).toBeVisible();
	await expect(wallpaper(page)).toHaveAttribute('aria-disabled', 'false');
	const { name, bytes } = await saveWith(page, 'Download: Phone wallpaper');
	expect(name).toBe('schedule-wallpaper.png');
	expect(sizeOf(bytes)).toEqual([1290, 2796]);
	// The top third, the bottom, then the classes. Test letters would show at the very end.
	expect(await colorsIn(page, bytes, [0, 0, 1290, 920])).toEqual(['10,10,12,255']);
	expect(await colorsIn(page, bytes, [0, 2440, 1290, 356])).toEqual(['10,10,12,255']);
	expect((await colorsIn(page, bytes, [0, 1000, 1290, 1400])).length).toBeGreaterThan(50);
	await expect(page.getByText('Download started.')).toBeVisible();
	await expect(page.getByText(FONT_WARNING)).toHaveCount(0);
	expect(errors).toEqual([]);
});

test('the PDF is one A4 page, and its code only loads when asked for', async ({ page }) => {
	const errors = watchErrors(page);
	const scripts: string[] = [];
	page.on('response', async (response) => {
		if (!response.url().endsWith('.js')) return;
		if ((await response.text().catch(() => '')).includes('PDFDocument')) scripts.push('pdf');
	});
	await openWith(page, twelveSubjects, { style: 'dark' });
	await confirm(page).click();
	await expect(wallpaper(page)).toHaveAttribute('aria-disabled', 'false');
	expect(scripts).toEqual([]);

	await page.getByRole('button', { name: 'Make PDF' }).click();
	const button = page.getByRole('button', { name: 'Download: A4 page to print' });
	await expect(button).toBeFocused();
	const { name, bytes } = await saveWith(page, 'Download: A4 page to print');
	expect(name).toBe('schedule-a4.pdf');
	const pdf = await PDFDocument.load(bytes);
	expect(pdf.getPageCount()).toBe(1);
	expect(pdf.getPage(0).getSize()).toEqual({ width: 841.89, height: 595.28 });
	expect(bytes.length).toBeGreaterThan(100_000);
	expect(scripts).toEqual(['pdf']);

	// A file made before a change is never offered after it
	await page.getByLabel('Colorful').check();
	await expect(page.getByRole('button', { name: 'Make PDF' })).toBeVisible();
	expect(errors).toEqual([]);
});

test('text that is not allowed in a picture file does not stop it', async ({ page }) => {
	const odd = { ...twelveSubjects[0]!, code: 'IT\u000b 301', room: '<R&"1">' };
	await openWith(page, [odd], { label: '1st Sem 📚'.slice(0, -1) });
	await confirm(page).click();
	await expect(wallpaper(page)).toHaveAttribute('aria-disabled', 'false');
	await saveWith(page, 'Download: Phone wallpaper');
	await expect(page.getByText(FONT_WARNING)).toHaveCount(0);
});

test('uses the right font even if it did not load with the page', async ({ page }) => {
	let blocked = 0;
	await page.route('**/*.woff2', (route) =>
		blocked++ ? route.continue() : route.abort('connectionreset')
	);
	await openWith(page, twelveSubjects);
	await expect.poll(() => blocked).toBeGreaterThan(0);
	await confirm(page).click();
	await expect(wallpaper(page)).toHaveAttribute('aria-disabled', 'false');
	await expect(page.getByText(FONT_WARNING)).toHaveCount(0);
});

test('offers another try when a file could not be made', async ({ page }) => {
	await page.route('**/*.woff2', (route) => route.abort('connectionreset'));
	await openWith(page, twelveSubjects);
	await confirm(page).click();
	const again = page.getByRole('button', { name: 'Try again: Phone wallpaper' });
	await expect(again).toBeVisible();
	await page.unroute('**/*.woff2');
	await again.click();
	await expect(wallpaper(page)).toHaveAttribute('aria-disabled', 'false');
});

test.describe('on an iPhone', () => {
	const { userAgent } = devices['iPhone 13'];
	test.use({
		userAgent,
		viewport: { width: 390, height: 664 },
		screen: { width: 390, height: 844 }
	});

	test('the share menu comes first, and closing it changes nothing', async ({ page }) => {
		await page.addInitScript(() => {
			const shared: string[][] = [];
			Object.assign(window, { shared });
			navigator.canShare = () => true;
			navigator.share = async (data) => {
				shared.push([...Object.keys(data!), data!.files![0]!.name]);
				throw new DOMException('closed', 'AbortError');
			};
		});
		await openWith(page, twelveSubjects);
		await confirm(page).click();
		const save = page.getByRole('button', { name: 'Save or share: Phone wallpaper' });
		await save.click();
		const shared = await page.evaluate(() => (window as unknown as { shared: unknown }).shared);
		expect(shared).toEqual([['files', 'schedule-wallpaper.png']]);
		await expect(save).toBeEnabled();
		await expect(page.getByText('did not open')).toHaveCount(0);
		await expect(wallpaper(page)).toBeEnabled();
	});
});

test.describe('inside Messenger', () => {
	test.use({
		userAgent:
			'Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/480.0;]'
	});

	test('says so before anything is typed, then offers a picture to hold', async ({ page }) => {
		const errors = watchErrors(page);
		await page.goto('/');
		await expect(page.getByRole('heading', { name: 'You are inside Messenger' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Open in your browser' })).toBeVisible();
		await addClass(page, one);
		await expect(page.getByText('will not move to your browser')).toBeVisible();
		await confirm(page).click();
		const picture = page.getByRole('img', { name: 'Your finished wallpaper' });
		await expect(picture).toHaveAttribute('src', /^data:image\/png/);
		await expect(page.getByRole('button', { name: /PDF|Download/ })).toHaveCount(0);
		expect(errors).toEqual([]);
	});
});

test('a normal browser gets no notice, and all of it fits a 320 px phone', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await openWith(page, twelveSubjects);
	await confirm(page).click();
	await expect(wallpaper(page)).toHaveAttribute('aria-disabled', 'false');
	await expect(page.getByText('You are inside')).toHaveCount(0);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	const heights = await page
		.locator('main button:visible')
		.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
	expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
});
