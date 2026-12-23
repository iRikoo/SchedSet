import { expect, test, type Page } from '@playwright/test';

const KEY = 'schedule.v1';

function watchErrors(page: Page) {
	const errors: string[] = [];
	page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
	page.on('pageerror', (error) => errors.push(error.message));
	return errors;
}

interface Typed {
	code: string;
	days: string[];
	start: string;
	end: string;
	room?: string;
}

async function addClass(page: Page, { code, days, start, end, room }: Typed) {
	await page.getByRole('button', { name: 'Add class' }).click();
	await expect(page.getByLabel('Subject code')).toBeFocused();
	await page.getByLabel('Subject code').fill(code);
	for (const day of days) await page.getByRole('button', { name: day, exact: true }).click();
	await page.getByLabel('Starts').fill(start);
	await page.getByLabel('Ends').fill(end);
	if (room) await page.getByLabel('Room').fill(room);
	await page.keyboard.press('Tab');
}

/** The saved classes, straight from the device */
const saved = (page: Page) =>
	page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{"meetings":[]}').meetings, KEY);

const drawing = (page: Page) => page.getByRole('img', { name: /class schedule/i });

const subjects: Typed[] = Array.from({ length: 12 }, (_, i) => ({
	code: `SUBJ ${i + 1}`,
	days: [['Monday', 'Wednesday'], ['Tuesday', 'Thursday'], ['Friday']][i % 3]!,
	start: `${String(7 + Math.floor(i / 3) * 2).padStart(2, '0')}:30`,
	end: `${String(9 + Math.floor(i / 3) * 2).padStart(2, '0')}:00`,
	room: `R${i + 1}`
}));

test('a typed 12-subject schedule survives a refresh', async ({ page }) => {
	test.setTimeout(60_000);
	const errors = watchErrors(page);
	await page.goto('/');
	for (const subject of subjects) await addClass(page, subject);
	const before = await saved(page);
	expect(before).toHaveLength(12);
	expect(before[0]).toMatchObject({
		code: 'SUBJ 1',
		days: [0, 2],
		start: 450,
		end: 540,
		room: 'R1'
	});

	await page.reload();
	for (const { code } of subjects) {
		await expect(page.locator('details').getByText(code, { exact: true }).first()).toBeAttached();
	}
	// One box for each day a subject meets
	const days = subjects.flatMap((subject) => subject.days).length;
	await expect(drawing(page).getByText(/^R\d+$/)).toHaveCount(days);
	expect(await saved(page)).toEqual(before);
	expect(errors).toEqual([]);
});

test('text typed just before a refresh is kept', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Add class' }).click();
	await page.getByLabel('Subject code').pressSequentially('IT 301');
	await page.reload();
	await expect.poll(() => saved(page)).toMatchObject([{ code: 'IT 301' }]);
});

test('a half-filled time drops the old one and says so', async ({ page }) => {
	await page.goto('/');
	await addClass(page, { code: 'IT 301', days: ['Monday'], start: '10:00', end: '11:00' });
	await page.getByLabel('Starts').focus();
	await page.keyboard.press('Delete');
	await page.getByLabel('Subject code').focus();
	await expect.poll(async () => (await saved(page))[0].start).toBeNull();
	await expect(page.getByText('1 class is not shown yet', { exact: false })).toBeVisible();
});

test('a class can end at midnight', async ({ page }) => {
	await page.goto('/');
	await addClass(page, { code: 'IT 301', days: ['Friday'], start: '21:00', end: '00:00' });
	await expect.poll(async () => (await saved(page))[0].end).toBe(1440);
	await expect(page.getByText('not shown yet', { exact: false })).toHaveCount(0);
});

test('a deleted class comes back with Undo', async ({ page }) => {
	await page.goto('/');
	await addClass(page, { code: 'IT 301', days: ['Monday'], start: '10:00', end: '11:00' });
	await page.getByRole('button', { name: /^Delete/ }).click();
	await expect.poll(async () => (await saved(page)).length).toBe(0);
	await page.getByRole('button', { name: /^Undo/ }).first().click();
	await expect.poll(() => saved(page)).toMatchObject([{ code: 'IT 301', start: 600 }]);
});

for (const name of ['Add class', 'Delete class']) {
	test(`"${name}" works on the first press, right after typing a time`, async ({ page }) => {
		await page.goto('/');
		await page.getByRole('button', { name: 'Add class' }).click();
		await page.getByLabel('Subject code').fill('IT 301');
		await page.getByRole('button', { name: 'Monday', exact: true }).click();
		await page.getByLabel('Starts').fill('10:00');
		await page.getByLabel('Ends').fill('11:00');
		// The hint above the button goes away once the time is saved, which must not move it mid-press
		const button = page.getByRole('button', { name });
		await button.scrollIntoViewIfNeeded();
		const box = (await button.boundingBox())!;
		await page.mouse.move(box.x + box.width / 2, box.y + box.height - 4);
		await page.mouse.down();
		await page.waitForTimeout(100);
		await page.mouse.up();
		await expect.poll(async () => (await saved(page)).length).toBe(name === 'Add class' ? 2 : 0);
	});
}

test('two open tabs do not overwrite each other', async ({ context }) => {
	const first = await context.newPage();
	const second = await context.newPage();
	await first.goto('/');
	await second.goto('/');
	await addClass(first, { code: 'IT 301', days: ['Monday'], start: '10:00', end: '11:00' });
	await expect(drawing(second).getByText('IT 301')).toBeAttached();
	await addClass(second, { code: 'IT 302', days: ['Monday'], start: '13:00', end: '14:00' });
	await expect(drawing(first).getByText('IT 302')).toBeAttached();
	expect(await saved(first)).toHaveLength(2);
});

test('a page that slept takes newer edits instead of overwriting them', async ({ context }) => {
	const old = await context.newPage();
	// A page kept for the Back button is not told what other tabs save
	await old.addInitScript(() =>
		window.addEventListener('storage', (event) => event.stopImmediatePropagation(), true)
	);
	await old.goto('/');
	const newer = await context.newPage();
	await newer.goto('/');
	await addClass(newer, { code: 'IT 301', days: ['Monday'], start: '10:00', end: '11:00' });
	await expect.poll(async () => (await saved(newer))[0]?.end).toBe(660);
	await expect(drawing(old).getByText('IT 301')).toHaveCount(0);
	await old.evaluate(() =>
		window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
	);
	await expect(drawing(old).getByText('IT 301')).toBeAttached();
	await old.getByRole('button', { name: 'Add class' }).click();
	await expect.poll(async () => (await saved(old)).length).toBe(2);
});

test('a picked time is saved without leaving the field', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Add class' }).click();
	await page.getByLabel('Starts').fill('10:00');
	await expect(page.getByLabel('Starts')).toBeFocused();
	await expect.poll(async () => (await saved(page))[0].start).toBe(600);
	await expect(page.getByLabel('Starts')).toBeFocused();
});

test('Undo in the deleted message only ever undoes the delete', async ({ page }) => {
	await page.goto('/');
	await addClass(page, { code: 'IT 302', days: ['Monday'], start: '13:00', end: '14:00' });
	await addClass(page, { code: 'IT 301', days: ['Monday'], start: '10:00', end: '11:00' });
	const message = page.getByRole('status').filter({ hasText: 'IT 301 deleted' });
	await page.getByRole('button', { name: 'Delete class' }).click();
	await message.getByRole('button', { name: 'Undo' }).click();
	await expect.poll(async () => (await saved(page)).length).toBe(2);

	await page.getByRole('button', { name: /^IT 301/ }).click();
	await page.getByRole('button', { name: 'Delete class' }).click();
	await expect(message).toBeVisible();
	await page.getByRole('button', { name: /^IT 302/ }).click();
	const friday = page.getByRole('button', { name: 'Friday', exact: true });
	await friday.click();
	await expect(message).toHaveCount(0);
	await friday.click();
	await expect(friday).toHaveAttribute('aria-pressed', 'false');
	await expect(message).toHaveCount(0);
});

test('says when a class is too small in the picture, or a paste was cut', async ({ page }) => {
	await page.goto('/');
	await addClass(page, { code: 'IT 302', days: ['Monday'], start: '07:00', end: '21:00' });
	await addClass(page, { code: 'IT 301', days: ['Friday'], start: '10:00', end: '10:10' });
	await expect(page.getByText('1 class is too small here')).toBeVisible();
	await page.getByLabel('Subject code').evaluate((input) => {
		const clipboardData = new DataTransfer();
		clipboardData.setData('text', 'COMPUTER SCIENCE 101 SECTION B');
		input.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
	});
	await expect(page.getByText('Cut to 20 characters')).toBeVisible();
});

test('the style survives a reload', async ({ page }) => {
	await page.goto('/');
	await page.getByLabel('Colorful').check();
	await page.reload();
	await expect(page.getByLabel('Colorful')).toBeChecked();
});

test('works, and says so, when the browser keeps nothing', async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(window, 'localStorage', {
			get() {
				throw new DOMException('blocked', 'SecurityError');
			}
		});
	});
	const errors = watchErrors(page);
	await page.goto('/');
	await addClass(page, { code: 'IT 301', days: ['Monday'], start: '10:00', end: '11:00' });
	await expect(drawing(page).getByText('IT 301')).toBeAttached();
	await expect(page.getByText('not keeping your schedule', { exact: false })).toBeVisible();
	expect(errors).toEqual([]);
});

test('fits a 320 px wide phone while editing', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await page.goto('/');
	await addClass(page, {
		code: 'W'.repeat(20),
		days: ['Monday', 'Sunday'],
		start: '10:00',
		end: '11:00',
		room: 'W'.repeat(40)
	});
	const width = await page.evaluate(() => document.documentElement.scrollWidth);
	expect(width).toBe(320);
	// iPhones zoom in on smaller text
	const sizes = await page
		.locator('main input:not([type=radio], [type=checkbox])')
		.evaluateAll((inputs) => inputs.map((input) => parseFloat(getComputedStyle(input).fontSize)));
	expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
});
