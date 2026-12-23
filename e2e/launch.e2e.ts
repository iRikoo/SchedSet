import { expect, test } from '@playwright/test';

test('a chat app gets a title, a description and a picture for the link', async ({
	page,
	request
}) => {
	await page.goto('/');
	const content = (name: string) =>
		page.locator(`meta[property="og:${name}"]`).getAttribute('content');
	expect(await content('title')).toBe(await page.title());
	expect(await content('description')).toBeTruthy();
	// Apps only take a full address, so look for the file under this one
	const image = await content('image');
	const picture = await request.get(new URL(image!, page.url()).pathname);
	expect(picture.headers()['content-type']).toBe('image/png');
	// Bytes 16 to 24 of a PNG are its width and height
	const bytes = await picture.body();
	expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630]);
	expect((await request.get('/apple-touch-icon.png')).ok()).toBe(true);
});

test('the not found page has its styles at any depth, and leads back', async ({
	page,
	request
}) => {
	const html = await (await request.get('/404.html')).text();
	// The host answers with this file whatever the address was
	await page.route('**/some/wrong/address', (route) =>
		route.fulfill({ status: 404, contentType: 'text/html', body: html })
	);
	const failed: string[] = [];
	page.on('response', (r) => {
		if (!r.ok() && !r.url().endsWith('/some/wrong/address')) failed.push(r.url());
	});
	await page.goto('/some/wrong/address');
	const back = page.getByRole('link', { name: 'Go to the schedule page' });
	await expect(back).toHaveCSS('min-height', /./);
	expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
	await page.waitForLoadState('networkidle');
	expect(failed).toEqual([]);
	await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
	await back.click();
	await expect(page.getByRole('heading', { name: 'Add your classes' })).toBeVisible();
});
