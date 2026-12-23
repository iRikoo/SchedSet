import { describe, expect, it } from 'vitest';
import type { Issue, IssueKind, Meeting } from '#lib/schedule/types.ts';
import { issueText, stillNeeds } from './issue-text.ts';

function make(id: string, more: Partial<Meeting> = {}): Meeting {
	return { id, code: 'IT 301', days: [0, 2], start: 540, end: 630, flags: [], ...more };
}
const issue = (kind: IssueKind, ids: string[] = ['a']): Issue => ({
	kind,
	ids,
	blocks: true
});
const say = (kind: IssueKind, more: Partial<Meeting> = {}) =>
	issueText(issue(kind), 'a', [make('a', more)]);

describe('issueText', () => {
	it('names a missing code', () => {
		expect(say('missing-code', { code: '' })).toBe('Needs a subject code');
	});

	it('names each missing part of the schedule', () => {
		expect(say('missing-schedule', { days: null })).toBe('Needs days');
		expect(say('missing-schedule', { start: null, end: null })).toBe(
			'Needs a start time and an end time'
		);
		expect(say('missing-schedule', { days: null, start: null, end: null })).toBe(
			'Needs days, a start time and an end time'
		);
	});

	it('explains a range that is not forward', () => {
		expect(say('invalid-range', { start: 600, end: 540 })).toBe('Ends before it starts');
		expect(say('invalid-range', { start: 600, end: 600 })).toBe('Starts and ends at the same time');
	});

	it('asks about unusual times', () => {
		expect(say('unusual-time', { start: 300, end: 420 })).toBe(
			'Starts before 6:00 AM. Is that right?'
		);
		expect(say('unusual-time', { start: 1260, end: 1350 })).toBe(
			'Ends after 10:00 PM. Is that right?'
		);
		expect(say('unusual-time', { start: 600, end: 615 })).toBe(
			'Shorter than 30 minutes. Is that right?'
		);
		expect(say('unusual-time', { start: 420, end: 900 })).toBe(
			'Longer than 6 hours. Is that right?'
		);
		expect(say('unusual-time', { start: 300, end: 1380 })).toBe(
			'Starts before 6:00 AM, ends after 10:00 PM and is longer than 6 hours. Is that right?'
		);
	});

	it('names the other class in a clash and the shared days', () => {
		const list = [
			make('a', { days: [0, 2, 4] }),
			make('b', { code: 'IT 302', days: [0, 2], start: 600, end: 690 })
		];
		const clash = issue('clash', ['a', 'b']);
		expect(issueText(clash, 'a', list)).toBe('Overlaps with IT 302 on Mon, Wed');
		expect(issueText(clash, 'b', list)).toBe('Overlaps with IT 301 on Mon, Wed');
	});

	it('tells apart two classes of one subject, and one with no code', () => {
		const clash = issue('clash', ['a', 'b']);
		expect(issueText(clash, 'a', [make('a'), make('b', { type: 'lab' })])).toBe(
			'Overlaps with IT 301 Lab on Mon, Wed'
		);
		expect(issueText(clash, 'a', [make('a'), make('b', { code: '' })])).toBe(
			'Overlaps with a class with no code on Mon, Wed'
		);
	});

	it('names the fields still in doubt', () => {
		expect(
			say('open-flag', {
				flags: [
					{ kind: 'missing-ampm', field: 'start' },
					{ kind: 'ambiguous-day', field: 'days' },
					{ kind: 'pairing', field: 'room', confirmed: true }
				]
			})
		).toBe('Check the start time and days');
	});

	it('mentions unread lines', () => {
		expect(issueText(issue('unread-lines', []), '', [])).toBe('Some lines were not read');
	});
});

describe('stillNeeds', () => {
	it('lists what a new class is missing', () => {
		const empty = make('a', { code: '', days: null, start: null, end: null });
		expect(stillNeeds(empty)).toBe('Still needs: code, days, start time, end time');
	});

	it('says nothing when the class is complete or has no set time', () => {
		expect(stillNeeds(make('a'))).toBe('');
		expect(stillNeeds(make('a', { days: null, start: null, end: null, noSetTime: true }))).toBe('');
	});
});
