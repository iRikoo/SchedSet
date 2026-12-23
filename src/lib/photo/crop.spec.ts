import { expect, it } from 'vitest';
import { moveCorner, turned, WHOLE } from './crop.ts';

it('moves one corner and leaves the opposite one', () => {
	expect(moveCorner(WHOLE, 'top left', 0.2, 0.1)).toEqual({
		left: 0.2,
		top: 0.1,
		right: 1,
		bottom: 1
	});
	expect(moveCorner(WHOLE, 'bottom right', -0.5, -0.25)).toEqual({
		left: 0,
		top: 0,
		right: 0.5,
		bottom: 0.75
	});
});

it('stays inside the picture and never gets too small to grab', () => {
	expect(moveCorner(WHOLE, 'top right', 3, -3)).toEqual(WHOLE);
	const small = moveCorner(WHOLE, 'top left', 5, 5);
	expect(small).toEqual({ left: 0.9, top: 0.9, right: 1, bottom: 1 });
});

it('keeps the same part after a turn, and is back after four', () => {
	const crop = { left: 0.25, top: 0, right: 1, bottom: 0.5 };
	expect(turned(crop)).toEqual({ left: 0.5, top: 0.25, right: 1, bottom: 1 });
	expect(turned(turned(turned(turned(crop))))).toEqual(crop);
});
