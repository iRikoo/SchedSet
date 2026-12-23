import { describe, expect, it } from 'vitest';
import { assignColors } from './colors.ts';
import type { Meeting } from './types.ts';

const list = (...codes: string[]): Meeting[] =>
	codes.map((code, i) => ({ id: `${i}`, code, days: null, start: null, end: null, flags: [] }));
const twelve = Array.from({ length: 12 }, (_, i) => `S${i}`);
const full = Object.fromEntries(twelve.map((key, i) => [key, i]));

describe('assignColors', () => {
	it('gives each subject the first free slot, one per spelling', () => {
		expect(assignColors({}, list('IT 301', 'it-301', 'GE 5'))).toEqual({ IT301: 0, GE5: 1 });
	});

	it('gives an empty code no slot', () => {
		expect(assignColors({}, list('', ' - '))).toEqual({});
	});

	it('keeps the slot of a deleted subject', () => {
		expect(assignColors({ IT301: 0 }, list('GE 5'))).toEqual({ IT301: 0, GE5: 1 });
	});

	it('does not change what it was given', () => {
		const before = { IT301: 0 };
		assignColors(before, list('GE 5'));
		expect(before).toEqual({ IT301: 0 });
	});

	it('takes the lowest slot nobody holds', () => {
		expect(assignColors({ A: 0, B: 2 }, list('C'))).toEqual({ A: 0, B: 2, C: 1 });
	});

	it('takes over the lowest slot held only by subjects that are gone', () => {
		const result = assignColors(
			{ ...full, OLD: 3 },
			list(...twelve.filter((k) => k !== 'S3' && k !== 'S5'), 'NEW')
		);
		expect(result.NEW).toBe(3);
		expect(result).not.toHaveProperty('S3');
		expect(result).not.toHaveProperty('OLD');
		expect(result.S5).toBe(5);
	});

	it('shares the least used slot, lowest first, when all are in use', () => {
		const result = assignColors(full, list(...twelve, 'M', 'N'));
		expect(result.M).toBe(0);
		expect(result.N).toBe(1);
	});

	it('does not count gone subjects as using a slot', () => {
		const result = assignColors({ ...full, OLD: 0, X: 0 }, list(...twelve, 'X', 'M'));
		expect(result.M).toBe(1);
	});

	it('moves the slot when a subject is renamed', () => {
		const renamed = { from: 'IT 301', to: 'IT 310' };
		expect(assignColors({ GE5: 0, IT301: 4 }, list('IT 310'), renamed)).toEqual({
			GE5: 0,
			IT310: 4
		});
	});

	it('does not move it while the old subject is still listed', () => {
		const renamed = { from: 'IT 301', to: 'IT 310' };
		expect(assignColors({ IT301: 4 }, list('IT 301', 'IT 310'), renamed)).toEqual({
			IT301: 4,
			IT310: 0
		});
	});

	it('does not move it onto a subject that has a slot, or onto an empty code', () => {
		expect(assignColors({ A: 0, B: 1 }, list('B'), { from: 'A', to: 'B' })).toEqual({ A: 0, B: 1 });
		expect(assignColors({ A: 0 }, list(''), { from: 'A', to: '' })).toEqual({ A: 0 });
	});
});
