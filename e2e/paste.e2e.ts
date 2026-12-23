import { expect, test, type Page } from '@playwright/test';
import { addClass, watchErrors } from './helpers.ts';

const box = (page: Page) => page.getByLabel('Paste your schedule');
const readIt = (page: Page) => page.getByRole('button', { name: 'Find my classes' });
const confirm = (page: Page) => page.getByRole('button', { name: 'Confirm and continue' });
const saved = (page: Page) =>
	page.evaluate(() => JSON.parse(localStorage.getItem('schedule.v1') ?? '{"meetings":[]}'));

async function paste(page: Page, text: string) {
	await box(page).fill(text);
	await readIt(page).click();
}

test('a clear schedule is read, confirmed and ready to save', async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto('/');
	await paste(
		page,
		'IT 301 Networking TTh 1:00-2:30 PM R204\nIT 302 Databases MWF 8:00-9:00 AM R301\nTotal Units 6'
	);
	await expect(page.getByText('2 classes read.')).toBeFocused();
	expect((await saved(page)).meetings).toMatchObject([
		{ code: 'IT 301', name: 'Networking', days: [1, 3], start: 780, end: 870, room: 'R204' },
		{ code: 'IT 302', days: [0, 2, 4], start: 480 }
	]);
	await confirm(page).click();
	await expect(page.getByText('Confirmed.')).toBeVisible();
	expect(errors).toEqual([]);
});

test('classes typed under each day are read', async ({ page }) => {
	await page.goto('/');
	await paste(
		page,
		'SCHEDULE 2nd SEM BSIT 2A\nMonday\nHCI - 9:30am to 11:30am (Mac Lab)\n\nTuesday\nIT 12 - 9:30am to 11:30am (JPL 207)'
	);
	await expect(page.getByText('2 classes read.')).toBeFocused();
	expect((await saved(page)).meetings).toMatchObject([
		{ code: 'HCI', days: [0], start: 570, end: 690, room: 'Mac Lab' },
		{ code: 'IT 12', days: [1], start: 570, end: 690, room: 'JPL 207' }
	]);
	await confirm(page).click();
	await expect(page.getByText('Confirmed.')).toBeVisible();
});

test('AM and PM are asked once for the mornings and once for the afternoons', async ({ page }) => {
	await page.goto('/');
	await paste(page, 'IT 1 M 7:30-9:00\nIT 2 T 9:00-10:30\nIT 3 W 1:00-2:30\nIT 4 F 3:00-4:30');
	await expect(page.getByText('4 classes read. 4 need a check.')).toBeVisible();
	const morning = page.getByRole('region', { name: /2 classes start in the morning/ });
	await expect(morning.getByRole('listitem')).toHaveCount(2);
	const first = morning.getByRole('listitem').first();
	await expect(first).toContainText(/IT 1\s+Mon · 7:30 – 9:00 AM/);
	await expect(first).toContainText('Written as “7:30-9:00”');
	// The card does not ask the same thing again
	await expect(page.getByText('Asked above: time')).toHaveCount(4);
	await expect(page.getByText(/No AM or PM in/)).toHaveCount(0);
	await morning.getByRole('button', { name: 'Yes, morning' }).click();
	await expect(morning).toHaveCount(0);

	const later = page.getByRole('region', { name: /2 classes start in the afternoon/ });
	await later.getByRole('button', { name: 'Check one by one' }).click();
	await expect(later).toHaveCount(0);
	const right = page.getByRole('button', { name: 'Looks right' });
	await expect(right).toHaveCount(2);
	await right.first().click();
	await expect(right).toHaveCount(1);
	await right.click();
	await expect(right).toHaveCount(0);
	await confirm(page).click();
	await expect(page.getByText('Confirmed.')).toBeVisible();
});

test('another reading can be picked on the card', async ({ page }) => {
	await page.goto('/');
	await paste(page, 'IT 1 M-W 9:00-10:00 AM');
	await expect(page.getByText('“M-W” can mean different days. Is Mon, Wed right?')).toBeVisible();
	await page.getByRole('button', { name: 'Mon, Tue, Wed' }).click();
	expect((await saved(page)).meetings).toMatchObject([{ days: [0, 1, 2], flags: [] }]);
	await expect(page.getByRole('button', { name: /^IT 1/ })).toBeFocused();
});

test('lines that were not read are shown, and can be added or dismissed', async ({ page }) => {
	await page.goto('/');
	await paste(page, 'IT 1 MWF 7-8AM\nRIZAL MWF 9-10AM LR1\nIT 9 Thesis');
	const unread = page.getByRole('region', { name: '2 lines were not read' });
	await expect(unread).toContainText('RIZAL MWF 9-10AM LR1');
	await unread.getByRole('button', { name: 'Not a class' }).last().click();
	await page.getByRole('button', { name: 'Add as class' }).click();
	const code = page.getByLabel('Subject code');
	await expect(code).toHaveValue('');
	await expect(page.getByLabel('Starts')).toHaveValue('09:00');
	await expect(page.getByLabel('Room')).toHaveValue('LR1');
	await code.fill('RIZAL');
	await code.press('Enter');
	await confirm(page).click();
	await expect(page.getByText('Confirmed.')).toBeVisible();
});

test('the text of a paste is never saved, only how many lines were not read', async ({ page }) => {
	await page.goto('/');
	await paste(page, 'Juan Dela Cruz 2023-00123\nIT 1 MWF 7-8AM\nSECRET MWF 9-10AM');
	await expect(page.getByText('1 class read.')).toBeVisible();
	const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
	expect(stored).not.toMatch(/SECRET|Cruz|00123/);
	await page.reload();
	await expect(page.getByText('no longer here')).toBeVisible();
	await page.getByRole('button', { name: 'Dismiss' }).click();
	await expect(page.getByText('not read')).toHaveCount(0);
});

test('pasting again asks first, and Undo brings the old list back', async ({ page }) => {
	await page.goto('/');
	await addClass(page, { code: 'OLD 1', days: ['Monday'], start: '10:00', end: '11:00' });
	await page.getByRole('button', { name: 'Add from text or photo' }).click();
	await expect(box(page)).toBeFocused();
	await paste(page, 'NEW 1 MWF 7-8AM');
	const dialog = page.getByRole('dialog', { name: 'You already have classes' });
	await dialog.getByRole('button', { name: 'Replace' }).click();
	const codes = async () => (await saved(page)).meetings.map((m: { code: string }) => m.code);
	expect(await codes()).toEqual(['NEW 1']);
	await page.getByRole('button', { name: 'Undo', exact: true }).click();
	expect(await codes()).toEqual(['OLD 1']);

	await page.getByRole('button', { name: 'Add from text or photo' }).click();
	await paste(page, 'NEW 1 MWF 7-8AM');
	await dialog.getByRole('button', { name: 'Add to list' }).click();
	expect(await codes()).toEqual(['OLD 1', 'NEW 1']);
});

test('says so when there is nothing to read, and changes nothing', async ({ page }) => {
	await page.goto('/');
	await readIt(page).click();
	await expect(page.getByText('Paste your schedule in the box first.')).toBeVisible();
	await paste(page, 'Hello there, this is a message.');
	await expect(page.getByText('No classes were found')).toBeVisible();
	await paste(page, 'Time\tMon\tTue\tWed\n7:00-8:00\tIT 1\t\tIT 1\n8:00-9:00\t\tIT 2\t');
	await expect(page.getByText('looks like a weekly grid')).toBeVisible();
	await expect(box(page)).toHaveValue(/Time/);
	expect((await saved(page)).meetings).toEqual([]);
});

test.describe('a copied web table', () => {
	test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

	async function pasteHtml(page: Page, html: string, text: string) {
		await page.evaluate(
			([html, text]) =>
				navigator.clipboard.write([
					new ClipboardItem({
						'text/html': new Blob([html!], { type: 'text/html' }),
						'text/plain': new Blob([text!], { type: 'text/plain' })
					})
				]),
			[html, text]
		);
		await box(page).focus();
		await page.keyboard.press('ControlOrMeta+V');
	}

	// Two header rows, a code cell over two rows, an empty day, and a line break inside a cell
	const html = `<img src="x" onerror="window.ran = true"><script>window.ran = true</script>
		<div>Juan Dela Cruz</div><table>
		<tr><th rowspan="2">Code</th><th rowspan="2">Title</th><th colspan="3">Schedule</th><th rowspan="2">Instructor</th></tr>
		<tr><th>Day</th><th>Time</th><th>Room</th></tr>
		<tr><td rowspan="2">IT 301</td><td>Networking 2</td><td>TTh</td><td>1:00-2:30 PM</td><td>R204</td><td>Reyes</td></tr>
		<tr><td></td><td>F</td><td>7:00-10:00 AM</td><td>CL2</td><td>Reyes</td></tr>
		<tr><td>RIZAL</td><td>Life of Rizal</td><td></td><td>8:00-9:00 AM</td><td>LR1</td><td>Cruz</td></tr>
		<tr><td>GE 5</td><td>Ethics</td><td>M<br>W</td><td>8:00-9:00 AM<br>1:00-2:00 PM</td><td>LR1<br>LR2</td><td>Cruz</td></tr>
		</table>`;

	test('keeps its columns, even with merged cells', async ({ page }) => {
		const errors = watchErrors(page);
		await page.goto('/');
		await pasteHtml(page, html, 'plain text that says nothing');
		await readIt(page).click();
		await expect(page.getByText('5 classes read. 3 need a check.')).toBeVisible();
		const { meetings, unreadCount } = await saved(page);
		expect(meetings).toMatchObject([
			{ code: 'IT 301', name: 'Networking 2', days: [1, 3], start: 780, room: 'R204', flags: [] },
			{ code: 'IT 301', name: 'Networking 2', days: [4], start: 420, room: 'CL2', flags: [] },
			{ code: 'RIZAL', days: null, start: 480, flags: [{ kind: 'unread', field: 'days' }] },
			{ code: 'GE 5', days: [0], start: 480, room: 'LR1', flags: [{ kind: 'pairing' }] },
			{ code: 'GE 5', days: [2], start: 780, room: 'LR2', flags: [{ kind: 'pairing' }] }
		]);
		expect(unreadCount).toBe(0);
		expect(await page.evaluate(() => 'ran' in window)).toBe(false);
		expect(errors).toEqual([]);
	});

	test('is read as text once the text was changed', async ({ page }) => {
		await page.goto('/');
		await pasteHtml(page, html, 'IT 9 MWF 7-8AM');
		await box(page).press('End');
		await page.keyboard.type(' R1');
		await readIt(page).click();
		await expect
			.poll(async () => (await saved(page)).meetings)
			.toMatchObject([{ code: 'IT 9', room: 'R1' }]);
	});
});

test('questions and unread lines fit a 320 px phone', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await page.goto('/');
	await paste(page, `IT 1 M-W 7:30-9:00 R1/R2\nIT 2 TH-F 9-10:30\n${'W'.repeat(90)} MWF 9-10AM`);
	await expect(page.getByRole('region', { name: '1 line was not read' })).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	const heights = await page
		.locator('main button:visible')
		.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
	// The browser may measure 44 as 43.9999
	expect(Math.round(Math.min(...heights) * 100) / 100).toBeGreaterThanOrEqual(44);
	const size = await page.evaluate(() => {
		document
			.querySelectorAll('button')
			.forEach((b) => b.textContent?.includes('Add from text') && b.click());
		return new Promise<string>((done) =>
			setTimeout(() => done(getComputedStyle(document.querySelector('textarea')!).fontSize), 100)
		);
	});
	expect(parseFloat(size)).toBeGreaterThanOrEqual(16);
});

test('dismissing the last unread line leads on to confirming', async ({ page }) => {
	await page.goto('/');
	await paste(page, 'IT 1 MWF 7-8AM\nIT 8 Thesis\nIT 9 Practicum');
	const list = page.getByRole('list', { name: 'What to fix' });
	await expect(list.getByRole('listitem').first()).toContainText('2 lines were not read');
	const dismiss = page.getByRole('button', { name: 'Not a class' });
	await dismiss.first().click();
	await expect(page.getByRole('heading', { name: '1 line was not read' })).toBeFocused();
	await dismiss.click();
	await expect(confirm(page)).toBeFocused();
	await expect(confirm(page)).toBeInViewport();
});

test('on a phone, step 3 has a way on to saving', async ({ page }) => {
	await page.goto('/');
	const onward = page.getByRole('button', { name: 'Continue to save' });
	await paste(page, 'IT 1 MWF 7-8AM');
	await expect(onward).toHaveCount(0);
	await confirm(page).click();
	await onward.click();
	await expect(page.getByRole('heading', { name: 'Save or share' })).toBeInViewport();
	await page.setViewportSize({ width: 1280, height: 900 });
	await expect(onward).toBeHidden();
});
