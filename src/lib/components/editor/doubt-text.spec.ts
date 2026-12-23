import { describe, expect, it } from 'vitest';
import { linesFromText } from '#lib/reading/lines.ts';
import { parseSchedule } from '#lib/reading/parse.ts';
import { doubtOf } from './doubt-text.ts';

const doubts = (row: string) => {
	const [meeting] = parseSchedule(linesFromText(`IT 1 ${row}`)).meetings;
	return meeting!.flags.map((flag) => {
		const { text, keep, options } = doubtOf(flag, meeting!);
		return [text, keep, ...options.map((option) => option.label)];
	});
};

describe('doubtOf', () => {
	it.each([
		[
			'T 730-900',
			['No AM or PM in “730-900”. Is 7:30 – 9:00 AM right?', 'Looks right', '7:30 – 9:00 PM']
		],
		[
			'M-W 9-10AM',
			['“M-W” can mean different days. Is Mon, Wed right?', 'Looks right', 'Mon, Tue, Wed']
		],
		[
			'F 11:00AM-12:00AM',
			[
				'“11:00AM-12:00AM” looks like a misprint. Is 12:00 PM right?',
				'Looks right',
				'Until midnight'
			]
		],
		['F 8-9AM R1/R2', ['Is R1/R2 the right room for this class?', 'Looks right']],
		['F 0830-100', ['The end time could not be read from “0830-100”.', null]]
	])('asks about %s', (row, expected) => {
		expect(doubts(row)).toEqual([expected]);
	});

	it('lets a missing room stay empty', () => {
		const flag = { kind: 'unread', field: 'room' } as const;
		const meeting = { id: 'a', code: 'X', days: null, start: null, end: null, flags: [flag] };
		expect(doubtOf(flag, meeting)).toMatchObject({
			text: 'No room was found.',
			keep: 'Leave it empty'
		});
	});

	it('offers both codes when a 5 may have been read as an S', () => {
		const flag = {
			kind: 'suspect-code',
			field: 'code',
			raw: 'ITS',
			options: [{ code: 'IT 5' }]
		} as const;
		const meeting = { id: 'a', code: 'ITS', days: null, start: null, end: null, flags: [] };
		const { text, keep, options } = doubtOf({ ...flag, options: [...flag.options] }, meeting);
		expect([text, keep, options.map(({ label }) => label)]).toEqual([
			'Is this ITS or IT 5? A 5 can look like an S in a photo.',
			'ITS',
			['IT 5']
		]);
	});
});
