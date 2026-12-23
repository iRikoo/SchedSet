import { PRESETS, wallpaperTarget, type ClockSpace } from '#lib/render/targets.ts';
import type { Target } from '#lib/render/types.ts';
import type { Place } from './place.ts';

export type Paper = 'phone' | 'a4';
export type PhoneSize = 'own' | keyof typeof PRESETS;

/** What the preview shows and the files are made with. Not part of the schedule, so never saved. */
export interface PictureOptions {
	paper: Paper;
	size: PhoneSize;
	clock: ClockSpace;
	readonly sizes: readonly { value: PhoneSize; label: string }[];
	readonly wallpaper: Target;
}

export function createPictureOptions(
	os: Place['os'],
	screen: { width: number; height: number },
	ratio: number
): PictureOptions {
	// A phone held sideways still wants an upright wallpaper
	const short = Math.min(screen.width, screen.height);
	const long = Math.max(screen.width, screen.height);
	const own = os !== 'other' && short > 0;
	const sizes: { value: PhoneSize; label: string }[] = [
		{ value: 'android', label: 'Android' },
		{ value: 'iphone', label: 'iPhone' }
	];
	if (own) sizes.unshift({ value: 'own', label: short < 600 ? 'This phone' : 'This tablet' });

	let paper = $state<Paper>('phone');
	let size = $state<PhoneSize>(own ? 'own' : 'android');
	let clock = $state<ClockSpace>('normal');
	const wallpaper = $derived.by(() => {
		const { width, height } =
			size === 'own' ? { width: short * ratio, height: long * ratio } : PRESETS[size];
		return wallpaperTarget(width, height, clock);
	});

	return {
		sizes,
		get paper() {
			return paper;
		},
		set paper(value) {
			paper = value;
		},
		get size() {
			return size;
		},
		set size(value) {
			size = value;
		},
		get clock() {
			return clock;
		},
		set clock(value) {
			clock = value;
		},
		get wallpaper() {
			return wallpaper;
		}
	};
}
