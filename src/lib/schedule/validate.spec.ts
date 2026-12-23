import { describe, expect, it } from 'vitest';
import { overlapping, twelveSubjects } from './fixtures.ts';
import type { Meeting } from './types.ts';
import { isDrawable, validate } from './validate.ts';

const good: Meeting = {
	id: 'a',
	code: 'IT 301',
	days: [0],
	start: 480,
	end: 570,
	flags: []
};
const make = (change: Partial<Meeting> = {}): Meeting => ({ ...good, ...change });
const kinds = (meetings: Meeting[], unread = 0) => validate(meetings, unread).map((i) => i.kind);

describe('validate', () => {
	it('finds nothing wrong with a full class', () => {
		expect(validate([good], 0)).toEqual([]);
	});

	it('blocks on a missing code', () => {
		expect(validate([make({ code: '' })], 0)).toEqual([
			{ kind: 'missing-code', ids: ['a'], blocks: true }
		]);
	});

	it.each([{ days: null }, { start: null }, { end: null }])('blocks when %o', (change) => {
		expect(validate([make(change)], 0)).toEqual([
			{ kind: 'missing-schedule', ids: ['a'], blocks: true }
		]);
	});

	it('does not ask a class with no set time for a schedule', () => {
		expect(kinds([make({ noSetTime: true, days: null, start: null, end: null })])).toEqual([]);
	});

	it.each([480, 470])('blocks an end of %i against a start of 480', (end) => {
		expect(validate([make({ end })], 0)).toEqual([
			{ kind: 'invalid-range', ids: ['a'], blocks: true }
		]);
	});

	it('reports a bad range even without days', () => {
		expect(kinds([make({ days: null, end: 400 })])).toEqual(['missing-schedule', 'invalid-range']);
	});

	it('raises one issue for a class with open doubts, and none once confirmed', () => {
		const flags: Meeting['flags'] = [
			{ kind: 'ambiguous-day', field: 'days' },
			{ kind: 'suspect-time', field: 'end' }
		];
		expect(validate([make({ flags })], 0)).toEqual([
			{ kind: 'open-flag', ids: ['a'], blocks: true }
		]);
		expect(
			kinds([make({ flags: flags.map((f) => ({ ...f, confirmed: true as const })) })])
		).toEqual([]);
	});

	it.each([
		['starting before 6 AM', 359, 480],
		['ending after 10 PM', 1260, 1321],
		['shorter than 30 minutes', 480, 509],
		['longer than 6 hours', 480, 841]
	])('warns about a class %s', (_, start, end) => {
		expect(validate([make({ start, end })], 0)).toEqual([
			{ kind: 'unusual-time', ids: ['a'], blocks: false }
		]);
	});

	it.each([
		['at 6 AM', 360, 450],
		['ending at 10 PM', 1230, 1320],
		['of 30 minutes', 480, 510],
		['of exactly 6 hours (12:30 to 18:30)', 750, 1110]
	])('accepts a class %s', (_, start, end) => {
		expect(kinds([make({ start, end })])).toEqual([]);
	});

	it('warns once for each pair that clashes, in list order', () => {
		const list = [make({ id: 'x', days: [0, 2] }), make({ id: 'y', days: [0, 2] })];
		expect(validate(list, 0)).toEqual([{ kind: 'clash', ids: ['x', 'y'], blocks: false }]);
	});

	it('lets classes follow each other or fall on other days', () => {
		expect(kinds([good, make({ id: 'b', start: 570, end: 660 })])).toEqual([]);
		expect(kinds([good, make({ id: 'b', days: [1] })])).toEqual([]);
	});

	it('leaves classes that cannot be drawn out of clashes', () => {
		expect(kinds([good, make({ id: 'b', days: null })])).toEqual(['missing-schedule']);
		expect(kinds([good, make({ id: 'b', start: 540, end: 500 })])).toEqual(['invalid-range']);
	});

	it('blocks on unread lines, with no class attached', () => {
		expect(validate([], 2)).toEqual([{ kind: 'unread-lines', ids: [], blocks: true }]);
	});

	it('lists class issues, then clashes, then unread lines', () => {
		expect(kinds([good, make({ id: 'b' }), make({ id: 'c', code: '', days: [4] })], 1)).toEqual([
			'missing-code',
			'clash',
			'unread-lines'
		]);
	});

	it('has nothing that blocks and no clash in twelveSubjects', () => {
		const issues = validate(twelveSubjects, 0);
		expect(issues.filter((i) => i.blocks || i.kind === 'clash')).toEqual([]);
	});

	it('finds three clashes at once and two in a chain', () => {
		const pairs = validate(overlapping, 0)
			.filter((i) => i.kind === 'clash')
			.map((i) => i.ids.map((id) => overlapping.find((m) => m.id === id)!.code[0]).join(''));
		expect(pairs).toEqual(['AB', 'AC', 'BC', 'DE', 'EF']);
	});
});

describe('isDrawable', () => {
	it('needs days, both times and an end after the start', () => {
		expect(isDrawable(good)).toBe(true);
		expect(isDrawable(make({ code: '' }))).toBe(true);
		expect(isDrawable(make({ days: null }))).toBe(false);
		expect(isDrawable(make({ start: null }))).toBe(false);
		expect(isDrawable(make({ end: null }))).toBe(false);
		expect(isDrawable(make({ end: 480 }))).toBe(false);
	});
});
