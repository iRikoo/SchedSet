import { describe, expect, it } from 'vitest';
import { createPictureOptions } from './options.svelte.ts';

describe('createPictureOptions', () => {
	it("starts with the phone's own screen", () => {
		const options = createPictureOptions('ios', { width: 390, height: 844 }, 3);
		expect(options.sizes.map((size) => size.label)).toEqual(['This phone', 'Android', 'iPhone']);
		expect(options.wallpaper).toMatchObject({ width: 1170, height: 2532 });
	});

	it('stays upright when the phone is held sideways', () => {
		const options = createPictureOptions('android', { width: 915, height: 412 }, 2.625);
		expect(options.wallpaper.width).toBeLessThan(options.wallpaper.height);
	});

	it('offers only the presets on a computer', () => {
		const options = createPictureOptions('other', { width: 1920, height: 1080 }, 1);
		expect(options.sizes.map((size) => size.value)).toEqual(['android', 'iphone']);
		expect(options.wallpaper).toMatchObject({ width: 1080, height: 2400 });
	});

	it('follows the picked size and clock space', () => {
		const options = createPictureOptions('other', { width: 1920, height: 1080 }, 1);
		options.size = 'iphone';
		options.clock = 'none';
		expect(options.wallpaper).toMatchObject({ width: 1290, height: 2796, clearTop: 0 });
	});
});
