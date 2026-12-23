import { describe, expect, it } from 'vitest';
import { A4, PRESETS, wallpaperTarget } from './targets.ts';

describe('wallpaperTarget', () => {
	it('clears the clock and the buttons', () => {
		expect(wallpaperTarget(1080, 2400, 'normal')).toEqual({
			kind: 'wallpaper',
			width: 1080,
			height: 2400,
			clearTop: 792,
			clearBottom: 312
		});
		expect(wallpaperTarget(1080, 2400, 'large')).toMatchObject({
			clearTop: 960,
			clearBottom: 312
		});
		expect(wallpaperTarget(1080, 2400, 'none')).toMatchObject({ clearTop: 0, clearBottom: 0 });
	});

	it.each([
		[720, 1600, 1080, 2400],
		[2160, 4800, 1440, 3200],
		[1290, 2796, 1290, 2796]
	])('keeps the shape of a %i by %i screen', (width, height, outWidth, outHeight) => {
		expect(wallpaperTarget(width, height, 'none')).toMatchObject({
			width: outWidth,
			height: outHeight
		});
	});

	it('has the phone presets and a landscape A4 page', () => {
		expect(PRESETS).toEqual({
			android: { width: 1080, height: 2400 },
			iphone: { width: 1290, height: 2796 }
		});
		expect(A4).toEqual({
			kind: 'a4',
			width: 3508,
			height: 2480,
			clearTop: 0,
			clearBottom: 0
		});
	});
});
