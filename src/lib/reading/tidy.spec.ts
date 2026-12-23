import { describe, expect, it } from 'vitest';
import { LIMITS } from '../schedule/schema.ts';
import { distance, isBreak, snippet, tidy } from './tidy.ts';

describe('tidy', () => {
	it.each([
		['IT 11*** - Networking 2', 'IT 11 - Networking 2'],
		['MATH *4* - Differential Calculus', 'MATH 4 - Differential Calculus'],
		['*RIZAL', 'RIZAL'],
		['* IT 301 MWF 9:00-10:00 AM', 'IT 301 MWF 9:00-10:00 AM'],
		['14:30:00', '2:30 PM'],
		['07:00:00', '7:00 AM'],
		['12:00:00', '12:00 PM'],
		['00:00:00', '12:00 AM'],
		['10:15:30', '10:15:30'],
		['07:00:00 AM', '07:00:00 AM']
	])('writes %s as %s', (text, clean) => {
		expect(tidy(text)).toBe(clean);
	});
});

it('cuts a long piece of text short', () => {
	expect(snippet('x'.repeat(90))).toHaveLength(LIMITS.raw);
});

it.each([
	['lunch', 'lunch', 0],
	['lunch', 'iunch', 1],
	['lunch', 'unch', 1],
	['', 'ab', 2]
])('counts the letters between %s and %s', (a, b, count) => {
	expect(distance(a, b)).toBe(count);
});

describe('isBreak', () => {
	it.each([
		['RECESS'],
		['Lunch Break'],
		['SNACKS'],
		['L U N C H'],
		['B R E A K T I M E'],
		['9:20-9:50', '(20)', 'B R E A K T I M E'],
		['12:00 PM - 1:00 PM', 'Lunch']
	])('knows %s', (...cells) => {
		expect(isBreak(cells, false)).toBe(true);
	});

	it.each([['Break Dancing'], ['PE 1', 'Break Dancing'], ['Recess Appointments']])(
		'leaves %s alone',
		(...cells) => {
			expect(isBreak(cells, false)).toBe(false);
		}
	);

	it('allows for one letter read wrong in a photo', () => {
		expect(isBreak(['L U N C', 'K'], true)).toBe(true);
		expect(isBreak(['L U N C', 'K'], false)).toBe(false);
	});
});
