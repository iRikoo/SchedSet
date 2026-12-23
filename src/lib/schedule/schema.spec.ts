import { describe, expect, it } from 'vitest';
import * as fixtures from './fixtures.ts';
import { LIMITS, meetingSchema, savedStateSchema } from './schema.ts';
import type { Meeting, SavedState } from './types.ts';

const good: Meeting = {
	id: 'a',
	code: 'IT 301',
	name: 'Information Assurance',
	type: 'lec',
	days: [1, 3],
	start: 780,
	end: 870,
	room: 'R204',
	flags: []
};
const state: SavedState = {
	version: 1,
	meetings: [good],
	colors: { IT301: 0 },
	style: 'minimal',
	label: '',
	unreadCount: 0,
	confirmedKey: null
};
const accepts = (change: object) => meetingSchema.safeParse({ ...good, ...change }).success;

describe('meetingSchema', () => {
	it.each(Object.entries(fixtures))('accepts every meeting in the %s sample', (_, meetings) => {
		for (const meeting of meetings) expect(meetingSchema.parse(meeting)).toEqual(meeting);
	});

	it('accepts a half-finished class, because work in progress is saved too', () => {
		expect(accepts({ code: '', days: null, start: null, end: null })).toBe(true);
		expect(accepts({ end: null })).toBe(true);
		expect(accepts({ start: 870, end: 780 })).toBe(true);
	});

	it('accepts a class that ends at midnight', () => {
		expect(accepts({ start: 1260, end: 1440 })).toBe(true);
	});

	it.each([
		['start after the day', { start: 1440 }],
		['end after midnight', { end: 1441 }],
		['end at zero', { end: 0 }],
		['part of a minute', { start: 780.5 }],
		['empty day list', { days: [] }],
		['repeated day', { days: [1, 1] }],
		['days out of order', { days: [3, 1] }],
		['a day that does not exist', { days: [7] }],
		['no set time, but with days', { noSetTime: true, start: null, end: null }],
		['no set time, but with a start', { noSetTime: true, days: null, end: null }],
		['no set time, but with an end', { noSetTime: true, days: null, start: null }],
		[
			'an option that changes nothing',
			{ flags: [{ kind: 'unread', field: 'days', options: [{}] }] }
		],
		['code too long', { code: 'x'.repeat(LIMITS.code + 1) }],
		['name too long', { name: 'x'.repeat(LIMITS.name + 1) }],
		['room too long', { room: 'x'.repeat(LIMITS.room + 1) }],
		['no id', { id: '' }]
	])('rejects %s', (_, change) => {
		expect(accepts(change)).toBe(false);
	});

	it('keeps at most 40 characters of the text a doubt came from', () => {
		const flag = { kind: 'missing-ampm', field: 'start' };
		expect(accepts({ flags: [{ ...flag, raw: '7:30-9:00' }] })).toBe(true);
		expect(accepts({ flags: [{ ...flag, raw: 'x'.repeat(41) }] })).toBe(false);
	});
});

describe('savedStateSchema', () => {
	it('accepts saved work', () => {
		expect(savedStateSchema.parse(state)).toEqual(state);
	});

	it.each([
		['another version', { version: 2 }],
		['an unknown style', { style: 'neon' }],
		['a color slot that does not exist', { colors: { IT301: 12 } }],
		[
			'too many classes',
			{ meetings: Array.from({ length: 61 }, (_, i) => ({ ...good, id: `${i}` })) }
		],
		['two classes with one id', { meetings: [good, good] }]
	])('rejects %s', (_, change) => {
		expect(savedStateSchema.safeParse({ ...state, ...change }).success).toBe(false);
	});
});
