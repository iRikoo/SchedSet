import { expect, test, type Page } from '@playwright/test';
import { watchErrors } from './helpers.ts';

// Getting the reading files and reading takes a few seconds
test.setTimeout(45_000);

const ROWS = [
	['Subject Code', 'Description', 'Days', 'Time', 'Room'],
	['IT 301', 'Networking', 'TTh', '1:00 PM - 2:30 PM', 'R204'],
	['IT 302', 'Database Systems', 'MWF', '8:00 AM - 9:00 AM', 'R301'],
	['RIZAL', 'Life of Rizal', 'Sat', '9:00 AM - 10:30 AM', 'JPL 207']
];

/** Opens the site with a screenshot of a school portal at hand, made by the browser itself */
async function open(page: Page, html: string) {
	const size = page.viewportSize()!;
	await page.setViewportSize({ width: 760, height: 300 });
	await page.setContent(
		`<style>body{font:16px Arial}td{padding:8px 12px;border:1px solid #999}</style>${html}`
	);
	const buffer = await page.screenshot();
	await page.setViewportSize(size);
	await page.goto('/');
	return { name: 'schedule.png', mimeType: 'image/png', buffer };
}
const table = `<table style="border-collapse:collapse">${ROWS.map(
	(row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`
).join('')}</table>`;

const pick = (page: Page) => page.getByLabel('Upload a photo');
const read = (page: Page) => page.getByRole('button', { name: 'Read photo' });
const saved = (page: Page) =>
	page.evaluate(() => localStorage.getItem('schedule.v1') ?? '{"meetings":[]}');

test('a screenshot is read on this site alone, and nothing of it is kept', async ({ page }) => {
	const errors = watchErrors(page);
	const others: string[] = [];
	page.on('request', (request) => {
		const { protocol, hostname } = new URL(request.url());
		if (protocol.startsWith('http') && hostname !== 'localhost') others.push(request.url());
	});
	const photo = await open(page, table);
	await pick(page).setInputFiles(photo);
	await expect(page.getByRole('heading', { name: 'Crop to your classes' })).toBeFocused();
	await read(page).click();
	await expect(page.getByText(/^3 classes read\./)).toBeFocused({ timeout: 30_000 });

	const state = await saved(page);
	expect(JSON.parse(state).meetings).toMatchObject([
		{ code: 'IT 301', days: [1, 3], start: 780, end: 870, room: 'R204' },
		{ code: 'IT 302', days: [0, 2, 4], start: 480, end: 540, room: 'R301' },
		{ code: 'RIZAL', days: [5], start: 540, end: 630, room: 'JPL 207' }
	]);
	await expect(page.getByAltText('Your schedule, as it was read')).toBeVisible();
	expect(state).not.toContain('data:image');
	expect(others).toEqual([]);
	expect(errors).toEqual([]);
	await page.reload();
	await expect(page.getByAltText('Your schedule, as it was read')).toHaveCount(0);
});

test('a sideways photo can be turned and cropped with the keyboard', async ({ page }) => {
	const sideways = `<div style="writing-mode:vertical-rl;font-size:20px;height:290px">IT 301 TTh 1:00-2:30 PM R204</div>`;
	const photo = await open(page, sideways);
	await pick(page).setInputFiles(photo);
	const rotate = page.getByRole('button', { name: 'Rotate' });
	const before = await page.locator('canvas').boundingBox();
	expect(before!.width).toBeGreaterThan(before!.height);
	for (let i = 0; i < 3; i++) await rotate.click();
	const after = await page.locator('canvas').boundingBox();
	expect(after!.height).toBeGreaterThan(after!.width);

	// The writing is at the bottom now, so the top can go
	const corner = page.getByRole('button', { name: /top right corner/ });
	const from = await corner.boundingBox();
	await corner.focus();
	await page.keyboard.press('Shift+ArrowDown');
	expect((await corner.boundingBox())!.y).toBeGreaterThan(from!.y + 10);
	await read(page).click();
	await expect(page.getByText(/^1 class read\./)).toBeVisible({ timeout: 30_000 });
	expect(JSON.parse(await saved(page)).meetings).toMatchObject([{ code: 'IT 301', days: [1, 3] }]);
});

test('a code that may end in a 5 is asked about once, for all its classes', async ({ page }) => {
	const rows = [
		['Code', 'Days', 'Time', 'Room'],
		['IT 1', 'MON', '7:00-9:00 AM', 'JPL 207'],
		['ITS', 'TUE', '7:00-9:00 AM', 'JPL 304'],
		['ITS', 'FRI', '1:00-4:00 PM', 'JPL 304'],
		['PE 2', 'SAT', '7:00-9:00 AM', 'JPL 101']
	];
	const cells = rows.map((row) => `<tr>${row.map((text) => `<td>${text}</td>`).join('')}</tr>`);
	const photo = await open(
		page,
		`<style>td{border:1px solid;padding:6px 24px}</style><table style="border-collapse:collapse;font-size:22px">${cells.join('')}</table>`
	);
	await pick(page).setInputFiles(photo);
	await read(page).click();
	await expect(page.getByText(/^4 classes read\./)).toBeVisible({ timeout: 30_000 });
	const question = page.getByText('Is this ITS or IT 5?');
	await expect(question).toHaveCount(2);
	await page.getByRole('button', { name: 'IT 5', exact: true }).first().click();
	await expect(question).toHaveCount(0);
	const codes = async () =>
		JSON.parse(await saved(page)).meetings.map(({ code }: { code: string }) => code);
	await expect.poll(codes).toEqual(['IT 1', 'IT 5', 'IT 5', 'PE 2']);
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(question).toHaveCount(2);
	await page.getByRole('button', { name: 'ITS', exact: true }).first().click();
	await expect(question).toHaveCount(0);
	expect(await codes()).toEqual(['IT 1', 'ITS', 'ITS', 'PE 2']);
});

test('blocks in a weekly grid get their time from where they stand', async ({ page }) => {
	const days = ['Monday', 'Tuesday', 'Wednesday'];
	const blocks = [
		{ day: 0, from: 0, rows: 3, text: 'ECJE 4<br>Statistics<br>MAF 205' },
		{ day: 1, from: 2, rows: 6, text: 'NSTP 2<br>Forensic<br>MAF 103' }
	];
	const cell = (x: number, y: number, w: number, h: number, text: string, style = '') =>
		`<div style="position:absolute;box-sizing:border-box;left:${x}px;top:${y}px;width:${w}px;height:${h}px;text-align:center;${style}">${text}</div>`;
	const grid = [
		...days.map((day, i) => cell(120 + i * 200, 4, 200, 24, day)),
		...Array.from({ length: 9 }, (_, i) =>
			cell(0, 34 + i * 28, 110, 28, `${7 + Math.floor(i / 2)}:${i % 2 ? '30' : '00'} AM`)
		),
		...blocks.map(({ day, from, rows, text }) =>
			cell(
				120 + day * 200,
				30 + from * 28,
				200,
				rows * 28,
				text,
				'background:#a4c2f4;border:2px solid'
			)
		)
	];
	const photo = await open(page, grid.join(''));
	await pick(page).setInputFiles(photo);
	await read(page).click();
	await expect(page.getByText('2 classes read. 2 need a check.')).toBeVisible({ timeout: 30_000 });
	expect(JSON.parse(await saved(page)).meetings).toMatchObject([
		{ code: 'ECJE 4', name: 'Statistics', days: [0], start: 420, end: 510, room: 'MAF 205' },
		{ code: 'NSTP 2', name: 'Forensic', days: [1], start: 480, end: 660, room: 'MAF 103' }
	]);
	await page.getByRole('button', { name: 'All match' }).click();
	await expect(page.getByText('was hard to see')).toHaveCount(0);
});

test('cards below the days are read', async ({ page }) => {
	const card = (...lines: string[]) =>
		`<div style="background:#fff;padding:12px;margin:8px;line-height:26px">${lines.join('<br>')}</div>`;
	const week = `<div style="display:flex;gap:20px;background:#eedffc">${[
		['MONDAY', card('7:00 AM - 10:00 AM', '<b>BACTERIOLOGY</b>', 'Mabini 205')],
		['TUESDAY', card('10:30 AM - 1:30 PM', '<b>CLIN CHEM</b>', 'Mabini 209')],
		['FRIDAY', card('2:00 PM - 5:00 PM', '<b>HEMATOLOGY</b>', 'Malvar 107')]
	]
		.map(([day, cards]) => `<div style="width:220px"><p>${day}</p>${cards}</div>`)
		.join('')}</div>`;
	const photo = await open(page, week);
	await pick(page).setInputFiles(photo);
	await read(page).click();
	await expect(page.getByText(/^3 classes read\./)).toBeVisible({ timeout: 30_000 });
	expect(JSON.parse(await saved(page)).meetings).toMatchObject([
		{ code: 'BACTERIOLOGY', days: [0], start: 420, end: 600, room: 'Mabini 205' },
		{ code: 'CLIN CHEM', days: [1], start: 630, end: 810, room: 'Mabini 209' },
		{ code: 'HEMATOLOGY', days: [4], start: 840, end: 1020, room: 'Malvar 107' }
	]);
});

test('says so when a file is no picture or holds no writing, and Cancel goes back', async ({
	page
}) => {
	const blank = await open(page, '');
	await pick(page).setInputFiles({
		name: 'broken.png',
		mimeType: 'image/png',
		buffer: Buffer.from('no picture')
	});
	await expect(page.getByText('This picture can’t be opened.')).toBeVisible();
	await expect(read(page)).toBeDisabled();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.getByLabel('Paste your schedule')).toBeFocused();

	await pick(page).setInputFiles(blank);
	await read(page).click();
	await expect(page.getByText('No writing was found.')).toBeVisible({ timeout: 30_000 });
	expect(await saved(page)).toBe('{"meetings":[]}');
});

test('text without classes goes into the box to be fixed', async ({ page }) => {
	const photo = await open(page, '<h1>Good morning everyone</h1>');
	await pick(page).setInputFiles(photo);
	await read(page).click();
	await expect(page.getByText('No classes were found in this photo.')).toBeVisible({
		timeout: 30_000
	});
	await expect(page.getByLabel('Paste your schedule')).toHaveValue(/Good morning/);
});

test('the crop step fits a 320 px phone', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	const photo = await open(page, table);
	await pick(page).setInputFiles(photo);
	await expect(page.locator('canvas')).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	for (const button of await page.locator('.photo button').all()) {
		expect(Math.round((await button.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
	}
});
