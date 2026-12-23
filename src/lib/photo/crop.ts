/** A part of a picture, in shares from 0 to 1 */
export interface Crop {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

export const WHOLE: Crop = { left: 0, top: 0, right: 1, bottom: 1 };
/** Smaller than this can't be grabbed anymore */
const LEAST = 0.1;

export type Corner = 'top left' | 'top right' | 'bottom left' | 'bottom right';
export const CORNERS: Corner[] = ['top left', 'top right', 'bottom left', 'bottom right'];

const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Moves one corner by a share of the picture. The opposite corner stays. */
export function moveCorner(crop: Crop, corner: Corner, dx: number, dy: number): Crop {
	const next = { ...crop };
	if (corner.endsWith('left')) next.left = within(crop.left + dx, 0, crop.right - LEAST);
	else next.right = within(crop.right + dx, crop.left + LEAST, 1);
	if (corner.startsWith('top')) next.top = within(crop.top + dy, 0, crop.bottom - LEAST);
	else next.bottom = within(crop.bottom + dy, crop.top + LEAST, 1);
	return next;
}

/** The same part of the picture after a quarter turn to the right */
export const turned = ({ left, top, right, bottom }: Crop): Crop => ({
	left: 1 - bottom,
	top: left,
	right: 1 - top,
	bottom: right
});
