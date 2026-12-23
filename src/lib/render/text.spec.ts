import { describe, expect, it } from 'vitest';
import { breakAnywhere, ellipsize, wrap } from './text.ts';
import type { Measure } from './types.ts';

// Every letter is 5 wide at size 10
const measure: Measure = (text, size) => text.length * size * 0.5;

describe('ellipsize', () => {
	it('leaves text that fits, and keeps as many letters as it can of the rest', () => {
		expect(ellipsize('CS 101', 30, 10, 700, measure)).toBe('CS 101');
		expect(ellipsize('COMPUTER', 30, 10, 700, measure)).toBe('COMPU…');
		expect(ellipsize('CS 101', 20, 10, 700, measure)).toBe('CS…');
	});
});

describe('breakAnywhere', () => {
	it('fills each line and loses no letter', () => {
		expect(breakAnywhere('BIOL101A', 30, 10, 700, measure)).toEqual(['BIOL10', '1A']);
		expect(breakAnywhere('CS 101', 15, 10, 700, measure)).toEqual(['CS', '101']);
	});

	it('gives up when one letter is too wide', () => {
		expect(breakAnywhere('CS', 4, 10, 700, measure)).toBeNull();
	});
});

describe('wrap', () => {
	it('breaks at spaces and says when something was cut', () => {
		expect(wrap('LONG CODE', 25, 10, 700, measure, 2)).toEqual({
			lines: ['LONG', 'CODE'],
			whole: true
		});
		expect(wrap('ONE TWO SIX', 30, 10, 500, measure, 2)).toEqual({
			lines: ['ONE', 'TWO S…'],
			whole: false
		});
	});
});
