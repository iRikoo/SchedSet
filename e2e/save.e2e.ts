import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { twelveSubjects } from '../src/lib/schedule/fixtures.ts';
import type { Meeting } from '../src/lib/schedule/types.ts';
import { addClass, watchErrors } from './helpers.ts';

const one = { code: 'IT 301', days: ['Monday'], start: '10:00', end: '11:00' };

const confirm = (page: Page) => page.getByRole('button', { name: 'Confirm and continue' });
const wallpaper = (page: Page) => page.getByRole('button', { name: 'Download: Phone wallpaper' });
const FONT_WARNING = 'The letters may look different';

/** The card of the class, not its line in the list of things to fix */
const summary = (page: Page) => page.getByRole('button', { name: /^IT 301(?!:)/ });

/** A switched off button is grey, whatever its class */
const blue = (page: Page) => page.locator('main .d-btn-primary:visible:not(:disabled, dialog *)');
const current = (page: Page) => page.locator('main h2[aria-current="step"]');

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

/** A finger or mouse held for a moment, which leaves the focused field and so saves it */
async function hold(page: Page, button: Locator) {
	await button.scrollIntoViewIfNeeded();
	const box = (await button.boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.waitForTimeout(100);
	await page.mouse.up();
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
	await expect(page.getByText('Add your classes in step 1 first.')).toBeVisible();
	await expect(confirm(page)).toHaveCount(0);
	await addClass(page, one);
	await expect(page.getByText('Confirm your classes in step 2 first.')).toBeVisible();
	await expect(wallpaper(page)).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Create PDF' })).toBeDisabled();

	await confirm(page).click();
	await expect(page.getByText('Confirmed.')).toBeVisible();
	await expect(wallpaper(page)).toBeEnabled();
	await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();

	// The look can change freely
	await page.getByLabel('Colorful').check();
	await page.getByText('More options').click();
	await page.getByRole('radio', { name: 'Large' }).check();
	await expect(wallpaper(page)).toBeEnabled();

	await page.getByLabel('Room').fill('R204');
	await page.keyboard.press('Tab');
	await expect(confirm(page)).toBeVisible();
	await expect(page.getByRole('button', { name: /: Phone wallpaper/ })).toBeDisabled();
	await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
	await expect(wallpaper(page)).toBeEnabled();
	expect(errors).toEqual([]);
});

test('with something left to fix, the button says so and goes there', async ({ page }) => {
	await page.goto('/');
	await addClass(page, { ...one, end: '09:00' });
	const left = page.getByRole('button', { name: '1 thing left to check' });
	await expect(left).toBeEnabled();
	await expect(confirm(page)).toHaveCount(0);
	await left.click();
	await expect(summary(page)).toBeFocused();
	await expect(page.getByRole('list', { name: 'What to fix' })).toContainText(
		'IT 301: Ends before it starts'
	);
	await expect(page.getByText('Confirmed.')).toHaveCount(0);
});

test('it goes to unread lines first, then questions, then classes', async ({ page }) => {
	await page.goto('/');
	await page
		.getByLabel('Paste your schedule')
		.fill('IT 1 M 7:30-9:00\nIT 2 T 9:00-10:30\nRIZAL MWF 9-10AM LR1');
	await page.getByRole('button', { name: 'Find my classes' }).click();
	await addClass(page, { ...one, end: '09:00' });
	const left = page.getByRole('button', { name: /left to check$/ });
	const goesTo = async (target: Locator) => {
		await left.click();
		await expect(target).toBeFocused();
		await expect(target).toBeInViewport();
	};

	await goesTo(page.getByRole('heading', { name: '1 line was not read' }));
	await page.getByRole('button', { name: 'Not a class' }).click();
	await goesTo(page.getByRole('heading', { name: /2 classes start in the morning/ }));
	await page.getByRole('button', { name: 'Yes, morning' }).click();
	await goesTo(summary(page));
});

test('an item to fix opens its class', async ({ page }) => {
	await page.goto('/');
	await addClass(page, { ...one, end: '09:00' });
	await addClass(page, { ...one, code: 'IT 302', days: ['Friday'] });
	const card = summary(page);
	await expect(card).toHaveAttribute('aria-expanded', 'false');
	await page.getByRole('button', { name: 'IT 301: Ends before it starts' }).click();
	await expect(card).toHaveAttribute('aria-expanded', 'true');
	await expect(card).toBeFocused();
	await expect(card).toBeInViewport();
});

for (const [where, viewport, heading] of [
	['a phone', null, 'Choose the look'],
	['a computer', { width: 1280, height: 900 }, 'Save or share']
] as const) {
	test(`confirming on ${where} goes to "${heading}"`, async ({ page }) => {
		if (viewport) await page.setViewportSize(viewport);
		await openWith(page, twelveSubjects);
		await confirm(page).click();
		const target = page.getByRole('heading', { name: heading });
		await expect(target).toBeFocused();
		await expect(target).toBeInViewport();
	});
}

test('there is one blue button at a time', async ({ page }) => {
	await page.goto('/');
	const only = async (name: string) => {
		await expect(blue(page)).toHaveCount(1);
		await expect(blue(page)).toHaveAccessibleName(name);
	};

	await only('Find my classes');
	await addClass(page, { ...one, end: '09:00' });
	await only('1 thing left to check');
	await page.getByLabel('Ends').fill('11:00');
	await page.keyboard.press('Tab');
	await only('Confirm and continue');
	await page.getByRole('button', { name: 'Add from text or photo' }).click();
	await only('Find my classes');
	await page.getByRole('button', { name: 'Cancel' }).click();
	await confirm(page).click();
	await only('Download: Phone wallpaper');
	await page.getByRole('radio', { name: 'A4 print' }).check();
	await only('Create PDF: A4 page to print');
});

test('a long list of things to fix fits a 320 px phone', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await openWith(
		page,
		twelveSubjects.map((meeting, i) => (i < 7 ? { ...meeting, code: '' } : meeting))
	);
	await expect(page.getByRole('list', { name: 'What to fix' })).toContainText('And 2 more');
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	const heights = await page
		.locator('main button:visible')
		.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
	// The browser may measure 44 as 43.9999
	expect(Math.round(Math.min(...heights) * 100) / 100).toBeGreaterThanOrEqual(44);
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

test('a press that finishes the last field does not confirm, the next one does', async ({
	page
}) => {
	await page.goto('/');
	await addClass(page, { ...one, code: '' });
	await page.getByLabel('Subject code').fill('IT 301');
	const left = page.getByRole('button', { name: '1 thing left to check' });
	await hold(page, left);
	await expect(confirm(page)).toBeVisible();
	await expect(page.getByText('Confirmed.')).toHaveCount(0);
	await confirm(page).click();
	await expect(page.getByText('Confirmed.')).toBeVisible();
});

test('pressing Continue straight from a changed field does not confirm', async ({ page }) => {
	await page.goto('/');
	await addClass(page, one);
	await confirm(page).click();
	await page.getByLabel('Room').fill('R204');
	await hold(page, page.getByRole('button', { name: 'Continue', exact: true }));
	await expect(confirm(page)).toBeVisible();
	await expect(page.getByText('Confirmed.')).toHaveCount(0);
	await confirm(page).click();
	await expect(page.getByText('Confirmed.')).toBeVisible();
});

test('a warning that the press itself brings up is shown before confirming', async ({ page }) => {
	await page.clock.install();
	await page.goto('/');
	await addClass(page, one);
	await addClass(page, { ...one, code: 'IT 302', start: '08:00', end: '09:00' });
	await expect(confirm(page)).toBeVisible();
	await confirm(page).scrollIntoViewIfNeeded();
	// A time also saves itself after a moment, which must not happen before the press
	await page.clock.pauseAt(Date.now() + 60_000);
	await page.getByLabel('Ends').fill('10:30');
	await hold(page, confirm(page));
	await page.clock.resume();
	await expect(page.getByText('There is 1 warning on your classes.')).toBeVisible();
	await expect(page.getByText('Confirmed.')).toHaveCount(0);
	await confirm(page).click();
	await expect(page.getByText('Confirmed.')).toBeVisible();
});

test('Enter on the focused button confirms', async ({ page }) => {
	await page.goto('/');
	await addClass(page, one);
	await confirm(page).focus();
	await page.keyboard.press('Enter');
	await expect(page.getByText('Confirmed.')).toBeVisible();
});

test('adding more after confirming makes step 1 the only current one', async ({ page }) => {
	await page.goto('/');
	await addClass(page, one);
	await confirm(page).click();
	await page.getByRole('button', { name: 'Add from text or photo' }).click();
	await expect(blue(page)).toHaveCount(1);
	await expect(blue(page)).toHaveAccessibleName('Find my classes');
	await expect(current(page)).toHaveCount(1);
	await expect(current(page)).toContainText('Add your classes');
});

test('after deleting all while adding, the paste box closes with the next class', async ({
	page
}) => {
	await page.goto('/');
	await addClass(page, one);
	await page.getByRole('button', { name: 'Add from text or photo' }).click();
	await page.getByRole('button', { name: 'Delete all classes' }).click();
	await page.getByRole('button', { name: 'Delete all', exact: true }).click();
	await addClass(page, one);
	await expect(page.getByLabel('Paste your schedule')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Add from text or photo' })).toBeVisible();
	await expect(current(page)).toHaveCount(1);
	await expect(current(page)).toContainText('Check your classes');
	await expect(blue(page)).toHaveCount(1);
	await expect(blue(page)).toHaveAccessibleName('Confirm and continue');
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
	expect(await colorsIn(page, bytes, [0, 0, 1290, 920])).toEqual(['0,0,0,255']);
	expect(await colorsIn(page, bytes, [0, 2440, 1290, 356])).toEqual(['0,0,0,255']);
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

	await page.getByRole('button', { name: 'Create PDF' }).click();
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
	await expect(page.getByRole('button', { name: 'Create PDF' })).toBeVisible();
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
		await expect(page.getByText('Your classes go with you.')).toBeVisible();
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
