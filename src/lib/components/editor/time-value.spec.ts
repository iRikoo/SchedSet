import { describe, expect, it } from 'vitest';
import { fromInputValue, toInputValue } from './time-value.ts';

describe('toInputValue', () => {
	it('writes 24-hour time', () => {
		expect(toInputValue(780)).toBe('13:00');
		expect(toInputValue(65)).toBe('01:05');
		expect(toInputValue(0)).toBe('00:00');
	});

	it('writes midnight at the end of the day as 00:00', () => {
		expect(toInputValue(1440)).toBe('00:00');
	});

	it('leaves a missing time empty', () => {
		expect(toInputValue(null)).toBe('');
	});
});

describe('fromInputValue', () => {
	it('reads 24-hour time', () => {
		expect(fromInputValue('13:00', 'start')).toBe(780);
		expect(fromInputValue('07:05', 'end')).toBe(425);
	});

	it('reads 00:00 as the start or the end of the day', () => {
		expect(fromInputValue('00:00', 'start')).toBe(0);
		expect(fromInputValue('00:00', 'end')).toBe(1440);
	});

	it('ignores seconds', () => {
		expect(fromInputValue('13:00:00', 'start')).toBe(780);
	});

	it('gives null for a half-filled or unreadable value', () => {
		expect(fromInputValue('', 'start')).toBeNull();
		expect(fromInputValue('', 'end')).toBeNull();
		expect(fromInputValue('10', 'start')).toBeNull();
		expect(fromInputValue('24:00', 'end')).toBeNull();
		expect(fromInputValue('10:75', 'end')).toBeNull();
	});
});
