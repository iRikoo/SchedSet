import { expect, type Page } from '@playwright/test';

/** Collects console errors, which is where anything the security policy blocks shows up */
export function watchErrors(page: Page) {
	const errors: string[] = [];
	page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
	page.on('pageerror', (error) => errors.push(error.message));
	return errors;
}

export interface Typed {
	code: string;
	days: string[];
	start: string;
	end: string;
	room?: string;
}

export async function addClass(page: Page, { code, days, start, end, room }: Typed) {
	await page.getByRole('button', { name: 'Add class' }).click();
	await expect(page.getByLabel('Subject code')).toBeFocused();
	await page.getByLabel('Subject code').fill(code);
	for (const day of days) await page.getByRole('button', { name: day, exact: true }).click();
	await page.getByLabel('Starts').fill(start);
	await page.getByLabel('Ends').fill(end);
	if (room) await page.getByLabel('Room').fill(room);
	await page.keyboard.press('Tab');
}
