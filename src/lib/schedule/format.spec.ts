import { describe, expect, it } from 'vitest';
import { formatDays, formatRange, formatSpan, formatTime } from './format.ts';

describe('formatTime', () => {
	it.each([
		[0, '12:00 AM'],
		[450, '7:30 AM'],
		[720, '12:00 PM'],
		[780, '1:00 PM'],
		[1439, '11:59 PM'],
		[1440, '12:00 AM']
	])('%i is %s', (minutes, text) => {
		expect(formatTime(minutes)).toBe(text);
	});
});

describe('formatRange', () => {
	it.each([
		[780, 870, '1:00 – 2:30 PM'],
		[690, 780, '11:30 AM – 1:00 PM'],
		[1260, 1440, '9:00 PM – 12:00 AM'],
		[660, 1440, '11:00 AM – 12:00 AM'],
		[0, 1440, '12:00 AM – 12:00 AM']
	])('%i to %i is %s', (start, end, text) => {
		expect(formatRange(start, end)).toBe(text);
	});
});

describe('formatDays', () => {
	it('uses short names', () => {
		expect(formatDays([1, 3])).toBe('Tue, Thu');
		expect(formatDays([6])).toBe('Sun');
	});
});

describe('formatSpan', () => {
	it.each([
		[[0, 1, 2, 3, 4], 'Mon – Fri'],
		[[0, 1, 2, 3], 'Mon – Thu'],
		[[0, 1, 2], 'Mon, Tue, Wed'],
		[[0, 1, 3, 4], 'Mon, Tue, Thu, Fri'],
		[[5], 'Sat']
	] as const)('%j is %s', (days, text) => {
		expect(formatSpan(days)).toBe(text);
	});
});
