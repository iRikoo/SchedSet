import { describe, expect, it } from 'vitest';
import {
	clean,
	cutOut,
	doubled,
	dropShapes,
	EDGE,
	grainOf,
	grayOf,
	isDesign,
	leanOf,
	pieceOf,
	type Gray
} from './pixels.ts';

type Paint = (x: number, y: number) => number;

function picture(width: number, height: number, paint: Paint): Gray {
	const data = new Uint8ClampedArray(width * height);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) data[y * width + x] = paint(x, y);
	return { width, height, data };
}

/** Rows of short strokes that stand in for letters: 20 pixels high, every 60 pixels */
const letters = (x: number, y: number) =>
	x > 60 && x < 740 && y > 40 && y < 560 && (((y - 40) % 60) + 60) % 60 < 20 && x % 14 < 5;
const at = ({ data, width }: Gray, x: number, y: number) => data[y * width + x]!;

it('makes gray from color', () => {
	expect([...grayOf([255, 255, 255, 255, 0, 0, 0, 255], 2, 1).data]).toEqual([255, 0]);
});

describe('clean', () => {
	it('evens out a shadow', () => {
		// The paper goes from 230 on the left to 130 on the right, and the ink with it
		const shade = (x: number) => 230 - x / 8;
		const result = clean(picture(800, 600, (x, y) => shade(x) * (letters(x, y) ? 0.3 : 1)));
		expect(at(result, 100, 50)).toBeLessThan(60);
		expect(at(result, 730, 50)).toBeLessThan(110);
		for (const x of [20, 400, 780]) expect(at(result, x, 90)).toBeGreaterThan(240);
	});

	it('turns light writing on a dark page around', () => {
		const result = clean(picture(800, 600, (x, y) => (letters(x, y) ? 230 : 25)));
		expect(at(result, 100, 50)).toBeLessThan(30);
		expect(at(result, 400, 90)).toBeGreaterThan(240);
	});

	it('takes out the lines of a table and says where they were', () => {
		const line = (x: number, y: number) =>
			x > 30 &&
			x < 770 &&
			y > 28 &&
			y < 572 &&
			(Math.abs(((y + 30) % 60) - 2) < 1.5 || Math.abs(x - 32) < 1.5);
		const result = clean(
			picture(800, 600, (x, y) => (letters(x, y) ? 20 : line(x, y) ? 180 : 255))
		);
		expect(result.across).toHaveLength(10);
		expect(result.across[0]).toBeCloseTo(32, -1);
		expect(result.down).toHaveLength(1);
		expect(at(result, 400, 92)).toBeGreaterThan(240);
		expect(at(result, 100, 50)).toBeLessThan(60);
	});

	it('finds no table lines in plain writing', () => {
		const result = clean(picture(800, 600, (x, y) => (letters(x, y) ? 20 : 255)));
		expect(result.across).toEqual([]);
		expect(result.down).toEqual([]);
	});

	it('smooths away the dots of a screen, but leaves a clean picture alone', () => {
		const dots = (x: number, y: number) => (x % 4 < 2 === y % 4 < 2 ? 30 : -30);
		const screen = picture(800, 600, (x, y) => (letters(x, y) ? 40 : 190) + dots(x, y));
		expect(grainOf(screen)).toBeGreaterThan(20);
		const result = clean(screen);
		for (const x of [20, 401, 782]) expect(at(result, x, 91)).toBeGreaterThan(225);
		expect(grainOf(picture(800, 600, (x, y) => (letters(x, y) ? 20 : 255)))).toBe(0);
	});

	it('shows white writing on a pale color by itself', () => {
		const band = (y: number) => y > 200 && y < 300;
		const word = (x: number, y: number) => x > 100 && x < 300 && y > 240 && y < 260 && x % 14 < 5;
		const { light } = clean(
			picture(800, 600, (x, y) => (band(y) ? (word(x, y) ? 255 : 160) : letters(x, y) ? 20 : 255))
		);
		expect(at(light, 114, 250)).toBeLessThan(90);
		expect(at(light, 400, 250)).toBeGreaterThan(240);
		expect(at(light, 100, 50)).toBeGreaterThan(240);
	});

	it('reads every color of a design as white paper, up to its sharp edges', () => {
		// A pale block with dark writing close to its edge, on black with white writing beside it
		const block = (x: number, y: number) => x > 200 && x < 420 && y > 32 && y < 300;
		const paint = (x: number, y: number) =>
			block(x, y) ? (letters(x, y) && x > 210 && x < 380 ? 60 : 225) : letters(x, y) ? 240 : 0;
		const result = clean(picture(800, 600, paint));
		// Writing on both is black
		for (const x of [100, 240, 604]) expect(at(result, x - (x % 14) + 2, 50)).toBeLessThan(110);
		// The strip above the first line, the gaps between letters, and the paper of both are white
		for (const [x, y] of [
			[300, 36],
			[234, 50],
			[108, 50],
			[300, 90],
			[600, 90]
		] as const) {
			expect(at(result, x, y), `${x}, ${y}`).toBeGreaterThan(200);
		}
	});

	it('knows a design from a photo by its few exact colors', () => {
		const design = picture(800, 600, (x, y) => (letters(x, y) ? 20 : x < 300 ? 200 : 240));
		expect(isDesign(design)).toBe(true);
		// As smooth, but the light changes over the page
		expect(isDesign(picture(800, 600, (x, y) => (letters(x, y) ? 20 : 255 - x / 6)))).toBe(false);
	});

	it('copes with an empty and with a tiny picture', () => {
		expect(clean(picture(300, 200, () => 255)).data.every((value) => value === 255)).toBe(true);
		expect(clean(picture(1, 1, () => 0))).toMatchObject({ width: 1, height: 1 });
	});
});

it.each([-0.12, -0.03, 0, 0.05, 0.2])('sees a lean of %s', (slope) => {
	const leaning = picture(800, 600, (x, y) => (letters(x, y - Math.round(slope * x)) ? 20 : 255));
	expect(leanOf(leaning).slope).toBeCloseTo(slope, 1.7);
});

it('sees lines that spread like a fan', () => {
	const fanned = picture(800, 600, (x, y) => {
		const lean = (0.06 * (y - 300)) / 600;
		return letters(x, Math.round(y - lean * (x - 400))) ? 20 : 255;
	});
	expect(leanOf(fanned).fan).toBeCloseTo(0.06, 1.7);
	expect(Math.abs(leanOf(fanned).slope)).toBeLessThan(0.01);
});

describe('dropShapes', () => {
	it('takes out lines and round corners, but no letters', () => {
		const corner = (x: number, y: number) => {
			const away = Math.hypot(x - 700, y - 100);
			return x > 700 && y < 100 && away > 48 && away < 51;
		};
		const line = (x: number, y: number) => y > 580 && y < 584 && x > 100 && x < 300;
		const page = picture(800, 600, (x, y) =>
			letters(x, y) && x < 600 ? 0 : corner(x, y) || line(x, y) ? 0 : 255
		);
		expect(at(page, 749, 98)).toBe(0);
		dropShapes(page);
		expect(at(page, 749, 98)).toBe(255);
		expect(at(page, 200, 582)).toBe(255);
		expect(at(page, 100, 50)).toBe(0);
	});
});

it('doubles a picture', () => {
	const small = picture(3, 2, (x, y) => x * 100 + y * 20);
	const large = doubled(small);
	expect([large.width, large.height]).toEqual([6, 4]);
	expect([...large.data.subarray(0, 6)]).toEqual([0, 50, 100, 150, 200, 200]);
	expect(at(large, 2, 1)).toBe(110);
});

describe('pieceOf', () => {
	const page = picture(800, 600, (x, y) => (letters(x, y) ? 0 : 255));
	it('gives a part of the page with white around it', () => {
		const piece = pieceOf(page, { x0: 98, y0: 41, x1: 198, y1: 81 })!;
		expect([piece.width, piece.height]).toEqual([100 + 2 * EDGE, 40 + 2 * EDGE]);
		expect(at(piece, EDGE, EDGE)).toBe(0);
		expect(at(piece, EDGE - 1, EDGE)).toBe(255);
	});
	it('gives nothing without writing, or outside the page', () => {
		expect(pieceOf(page, { x0: 98, y0: 62, x1: 198, y1: 98 })).toBeNull();
		expect(pieceOf(page, { x0: 798, y0: 0, x1: 900, y1: 100 })).toBeNull();
	});
});

describe('cutOut', () => {
	const page = picture(200, 100, (x, y) => (x >= 50 && x < 90 && y >= 40 && y < 60 ? 0 : 255));

	it('takes the writing with white around it, and stretches it', () => {
		const cell = cutOut(page, { x0: 20, y0: 20, x1: 150, y1: 80 }, 1.5, 1)!;
		expect([cell.width, cell.height]).toEqual([40 * 1.5 + 28, 20 + 28]);
		expect(at(cell, 30, 24)).toBe(0);
		expect(at(cell, 5, 5)).toBe(255);
	});

	it('gives nothing for an empty cell', () => {
		expect(cutOut(page, { x0: 100, y0: 0, x1: 300, y1: 200 }, 1, 1)).toBeNull();
	});
});
