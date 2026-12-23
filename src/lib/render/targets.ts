import type { Target } from './types.ts';

export type ClockSpace = 'none' | 'normal' | 'large';

/** Share of the height to keep clear at the top and bottom. Starting values, to tune on real phones. */
const CLEAR: Record<ClockSpace, [top: number, bottom: number]> = {
	none: [0, 0],
	normal: [0.33, 0.13],
	large: [0.4, 0.13]
};

export function wallpaperTarget(width: number, height: number, clock: ClockSpace): Target {
	const outWidth = Math.min(1440, Math.max(1080, Math.round(width)));
	const outHeight = Math.round((height * outWidth) / width);
	const [top, bottom] = CLEAR[clock];
	return {
		kind: 'wallpaper',
		width: outWidth,
		height: outHeight,
		clearTop: Math.round(outHeight * top),
		clearBottom: Math.round(outHeight * bottom)
	};
}

export const PRESETS = {
	android: { width: 1080, height: 2400 },
	iphone: { width: 1290, height: 2796 }
} as const;

/** Landscape, 300 dpi */
export const A4: Target = { kind: 'a4', width: 3508, height: 2480, clearTop: 0, clearBottom: 0 };
