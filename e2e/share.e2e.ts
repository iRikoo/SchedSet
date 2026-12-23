import { expect, test, type Page } from '@playwright/test';
import { assignColors } from '../src/lib/schedule/colors.ts';
import { twelveSubjects } from '../src/lib/schedule/fixtures.ts';
import type { Meeting } from '../src/lib/schedule/types.ts';
import { encodeShare } from '../src/lib/share/link.ts';
import { addClass, watchErrors } from './helpers.ts';

const one = { code: 'IT 301', days: ['Tuesday', 'Thursday'], start: '13:00', end: '14:30' };
const confirm = (page: Page) => page.getByRole('button', { name: 'Confirm and continue' });
const copy = (page: Page) => page.getByRole('button', { name: 'Copy link' });
const question = (page: Page) => page.getByRole('dialog', { name: 'Open the shared schedule?' });
const codes = (page: Page) =>
	page.evaluate((): string[] =>
		JSON.parse(localStorage.getItem('schedule.v1') ?? '{"meetings":[]}').meetings.map(
			(m: { code: string }) => m.code
		)
	);
const linkTo = (meetings: Meeting[], label = '') =>
	`/#${encodeShare({ meetings, colors: assignColors({}, meetings), style: 'colorful', label })}`;
const theirs = linkTo(twelveSubjects, 'BSIT 3A');
const other = linkTo([{ ...twelveSubjects[0]!, code: 'GE 99' }]);

/** Follows a link in the page that is already open, the way a pasted address does */
const follow = (page: Page, link: string) =>
	page.evaluate((hash) => (location.hash = hash), link.slice(1));

test.describe('copying', () => {
	test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

	test('a confirmed schedule is copied, and a classmate opens the same one', async ({
		page,
		browser
	}) => {
		const errors = watchErrors(page);
		await page.goto('/');
		await expect(copy(page)).toBeDisabled();
		await addClass(page, { ...one, room: 'R204' });
		await expect(copy(page)).toBeDisabled();
		await confirm(page).click();
		await copy(page).click();
		await expect(page.getByText('Link copied.')).toBeVisible();
		const link = await page.evaluate(() => navigator.clipboard.readText());
		expect(link).toMatch(/^http:\/\/localhost:4173\/#s=1\.[\w-]+\.[0-9a-f]{8}$/);
		expect(errors).toEqual([]);

		const classmate = await (await browser.newContext()).newPage();
		const theirErrors = watchErrors(classmate);
		await classmate.goto(link);
		await expect(classmate.getByText('This schedule came from a link.')).toBeFocused();
		await expect(classmate.getByRole('button', { name: /^IT 301/ })).toContainText('R204');
		await expect(confirm(classmate)).toBeEnabled();
		expect(theirErrors).toEqual([]);
		await classmate.context().close();

		// A change locks it again
		await page.getByRole('button', { name: 'Friday', exact: true }).click();
		await expect(copy(page)).toBeDisabled();
	});
});

test('the link is shown to copy by hand when copying is blocked', async ({ page }) => {
	await page.addInitScript(() => {
		navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'));
	});
	await page.goto('/');
	await addClass(page, one);
	await confirm(page).click();
	await copy(page).click();
	const box = page.getByRole('textbox', { name: 'Link for classmates' });
	await expect(box).toBeFocused();
	await expect(box).toHaveValue(/#s=1\./);
	const selected = await box.evaluate((el: HTMLInputElement) => [
		el.selectionStart,
		el.selectionEnd! - el.value.length
	]);
	expect(selected).toEqual([0, 0]);
});

test('an opened link leaves the address, so a refresh keeps the changes', async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto(theirs);
	await expect(page.getByText('This schedule came from a link.')).toBeVisible();
	await expect(page).toHaveURL('/');
	await expect(page.getByLabel('Title')).toHaveValue('BSIT 3A');
	await expect(page.getByRole('radio', { name: 'Colorful' })).toBeChecked();
	await page.getByRole('button', { name: /^IT 303/ }).click();
	await page.getByRole('button', { name: 'Delete class' }).click();
	await page.reload();
	await expect(page.getByRole('button', { name: /^IT 302/ }).first()).toBeVisible();
	expect(await codes(page)).toHaveLength(twelveSubjects.length - 1);
	expect(await codes(page)).not.toContain('IT 303');
	expect(errors).toEqual([]);
});

test('asks before opening over another schedule, and gives the old one back', async ({ page }) => {
	await page.goto('/');
	await addClass(page, one);
	await confirm(page).click();

	await follow(page, theirs);
	await expect(question(page)).toContainText('The link has 14 classes, BSIT 3A.');
	await page.keyboard.press('Escape');
	await expect(page).toHaveURL('/');
	expect(await codes(page)).toEqual(['IT 301']);

	await follow(page, theirs);
	await question(page).getByRole('button', { name: 'Open shared schedule' }).click();
	await expect(page.getByText('This schedule came from a link.')).toBeVisible();
	expect(await codes(page)).toHaveLength(twelveSubjects.length);
	await expect(copy(page)).toBeDisabled();

	// Still there on the next visit
	await page.reload();
	await page.getByRole('button', { name: 'Restore my previous schedule' }).click();
	expect(await codes(page)).toEqual(['IT 301']);
	await expect(copy(page)).toBeEnabled();
	await expect(page.getByText('Your previous schedule is back.')).toBeFocused();
	await expect(page.getByText('is kept on this device')).toHaveCount(0);
});

test('the kept schedule can be deleted, and Undo brings it back', async ({ page }) => {
	await page.goto('/');
	await addClass(page, one);
	await follow(page, theirs);
	await question(page).getByRole('button', { name: 'Open shared schedule' }).click();
	await page.getByRole('button', { name: 'Delete it' }).click();
	await expect(page.getByText('Your previous schedule was deleted.')).toBeFocused();
	const undo = page.getByRole('button', { name: 'Undo', exact: true });
	await undo.click();
	await expect(page.getByText('Your previous schedule was deleted.')).toHaveCount(0);
	await expect(page.getByText('is kept on this device')).toBeVisible();
	await undo.click();
	expect(await codes(page)).toEqual(['IT 301']);
	await expect(page.getByText('is kept on this device')).toHaveCount(0);
});

test('a second link that comes while the question is open can still be opened', async ({
	page
}) => {
	await page.goto('/');
	await addClass(page, one);
	await follow(page, theirs);
	await expect(question(page)).toContainText('14 classes');
	await follow(page, other);
	await expect(question(page)).toContainText('The link has 1 class.');
	// The first question's close event has come by now
	await page.waitForTimeout(100);
	await expect(page).toHaveURL(other);
	await question(page).getByRole('button', { name: 'Open shared schedule' }).click();
	await expect(page.getByRole('button', { name: /^GE 99/ })).toBeVisible();
	await page.getByRole('button', { name: 'OK' }).click();
	await expect(page.getByRole('heading', { name: 'Check your classes' })).toBeFocused();
});

test('a second link keeps the own schedule, and warns when it would not', async ({ page }) => {
	await page.goto('/');
	await addClass(page, one);
	const open = question(page).getByRole('button', { name: 'Open shared schedule' });
	await follow(page, theirs);
	await open.click();
	await follow(page, other);
	await expect(question(page)).toContainText('Those came from a link and were not changed');
	await open.click();
	await expect(page.getByText('kept on this device: 1 class.')).toBeVisible();

	await page.getByRole('button', { name: /^GE 99/ }).click();
	await page.getByRole('button', { name: 'Saturday', exact: true }).click();
	await follow(page, theirs);
	await expect(question(page)).toContainText('takes the place of the older schedule');
});

test('the link of the schedule already here asks nothing and keeps it confirmed', async ({
	page
}) => {
	await page.goto(theirs);
	await confirm(page).click();
	await follow(page, theirs);
	await expect(page.getByText('the same classes you already have')).toBeVisible();
	await expect(question(page)).toBeHidden();
	await expect(copy(page)).toBeEnabled();
	await expect(page).toHaveURL('/');
});

test('a damaged link says so and changes nothing', async ({ page }) => {
	await page.goto('/');
	await addClass(page, one);
	await follow(page, theirs.slice(0, -20));
	await expect(page.getByText('This link is damaged or was cut short')).toBeVisible();
	expect(await codes(page)).toEqual(['IT 301']);
	await page.getByRole('button', { name: 'OK' }).click();
	await expect(page.getByText('This link is damaged')).toHaveCount(0);
	await expect(page).toHaveURL('/');

	await follow(page, '/#s=2.abc.def');
	await expect(page.getByText('made with a newer version')).toBeVisible();
	await page.getByRole('button', { name: 'OK' }).click();
	await expect(page).toHaveURL('/#s=2.abc.def');
});

test('the address is left alone when the browser keeps nothing', async ({ page }) => {
	await page.addInitScript(() => {
		Storage.prototype.setItem = () => {
			throw new DOMException('full', 'QuotaExceededError');
		};
	});
	await page.goto(other);
	await expect(page.getByText('This schedule came from a link.')).toBeVisible();
	await expect(page).toHaveURL(other);
	await page.reload();
	await expect(page.getByRole('button', { name: /^GE 99/ })).toBeVisible();
});

test.describe('inside Messenger', () => {
	test.use({
		userAgent:
			'Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/480.0;]'
	});

	test('the schedule goes along to the browser, but only once nothing is left to fix', async ({
		page
	}) => {
		await page.goto(other);
		await expect(page.getByText('Your classes go with you.')).toBeVisible();
		const leave = page.getByRole('button', { name: 'Open in your browser' });
		await page.getByRole('button', { name: /^GE 99/ }).click();
		await page.getByLabel('Subject code').fill('');
		await page.getByLabel('Subject code').press('Enter');
		await expect(page.getByText('first finish what is marked')).toBeVisible();
		await expect(leave).toHaveCount(0);

		await page.getByLabel('Subject code').fill('GE 7');
		await page.getByLabel('Subject code').press('Enter');
		// Nothing here can open an intent:// address, but the browser reports the attempt
		const cdp = await page.context().newCDPSession(page);
		await cdp.send('Page.enable');
		const asked = new Promise<string>((done) =>
			cdp.on('Page.frameRequestedNavigation', ({ url }) => done(url))
		);
		await leave.click();
		const url = await asked;
		expect(url).toMatch(/^intent:\/\/localhost:4173\/#s=1\.[\w-]+\.[0-9a-f]{8}#Intent;/);

		const hash = /#s=[^#]+/.exec(url)![0];
		const outside = await page.context().browser()!.newContext();
		const browser = await outside.newPage();
		await browser.goto(`/${hash}`);
		await expect(browser.getByRole('button', { name: /^GE 7/ })).toBeVisible();
		await outside.close();
	});
});

test('the question and the notices fit a 320 px phone', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await page.goto('/');
	await addClass(page, one);
	await follow(page, theirs);
	const open = question(page).getByRole('button', { name: 'Open shared schedule' });
	expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
	await open.click();
	await expect(page.getByText('Your previous schedule is kept')).toBeVisible();
	await confirm(page).click();
	await expect(copy(page)).toBeEnabled();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	const heights = await page
		.locator('main button:visible')
		.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
	expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
});
