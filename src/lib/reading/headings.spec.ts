import { describe, expect, it } from 'vitest';
import { formatRange } from '../schedule/format.ts';
import { linesFromText } from './lines.ts';
import { parseSchedule } from './parse.ts';

const parse = (text: string) => parseSchedule(linesFromText(text));

/** One line per class: code, name, type, days, time, room, then its doubts */
const read = (text: string) =>
	parse(text).meetings.map((m) => {
		const time = m.start !== null && m.end !== null ? formatRange(m.start, m.end) : '';
		const flags = m.flags.map((flag) => `${flag.kind}/${flag.field}`).join(' ');
		return [m.code, m.name, m.type, m.days?.join(''), time, m.room, flags]
			.filter(Boolean)
			.join(' | ');
	});

const TYPED = `SCHEDULE 2nd SEM BSIT 2A
Monday
HCI - 9:30am to 11:30am (Mac Lab)
RPH - 2:30pm to 4:00pm (JPL 207)
MATH 3C - 4:00pm to 5:30pm (JPL 207)

Tuesday
Networking - 7:00am to 9:00am (CISCO LAB)
IT 12 - 9:30am to 11:30am (JPL 207)
PE 4 - 12:30pm to 2:30pm (GYM)

Wednesday
Capstone - 7:30am to 10:00am (Not assigned)
HCI - 10:30am to 1:30pm (MAC Lab)
RPH - 2:30pm to 4:00pm (JPL 207)
MATH 3C - 4:00pm to 5:30pm (JPL 207)

Thursday
Networking - 7:00am to 10:00am (CISCO LAB)
IT 12 - 10:30am to 1:30pm (SHL 207)
Math 4 - 2:30pm to 5:30pm (JPL 312)

Friday
Comp 5 - 7:00am to 1:00pm`;

describe('classes listed under their day', () => {
	it('reads a schedule typed by hand, with nothing left over', () => {
		expect(read(TYPED)).toEqual([
			'HCI | 0 | 9:30 – 11:30 AM | Mac Lab',
			'RPH | 0 | 2:30 – 4:00 PM | JPL 207',
			'MATH 3C | 0 | 4:00 – 5:30 PM | JPL 207',
			'Networking | 1 | 7:00 – 9:00 AM | CISCO LAB',
			'IT 12 | 1 | 9:30 – 11:30 AM | JPL 207',
			'PE 4 | 1 | 12:30 – 2:30 PM | GYM',
			'Capstone | 2 | 7:30 – 10:00 AM | Not assigned',
			'HCI | 2 | 10:30 AM – 1:30 PM | MAC Lab',
			'RPH | 2 | 2:30 – 4:00 PM | JPL 207',
			'MATH 3C | 2 | 4:00 – 5:30 PM | JPL 207',
			'Networking | 3 | 7:00 – 10:00 AM | CISCO LAB',
			'IT 12 | 3 | 10:30 AM – 1:30 PM | SHL 207',
			'Math 4 | 3 | 2:30 – 5:30 PM | JPL 312',
			'Comp 5 | 4 | 7:00 AM – 1:00 PM'
		]);
		expect(parse(TYPED).leftovers).toEqual([]);
	});

	it.each([
		['MONDAY:', '0'],
		['*Monday*', '0'],
		['📅 Mon', '0'],
		['Monday (Online)', '0'],
		['Monday/Wednesday', '02'],
		['Tue & Thu', '13'],
		['MWF', '024'],
		['Saturday', '5']
	])('takes %s as a heading', (heading, days) => {
		expect(read(`${heading}\nHCI - 9:30am to 11:30am`)).toEqual([
			`HCI | ${days} | 9:30 – 11:30 AM`
		]);
	});

	it.each([
		['HCI 9:30-11:30am Mac Lab', 'HCI | 0 | 9:30 – 11:30 AM | Mac Lab'],
		['HCI (9:30am-11:30am) JPL 207', 'HCI | 0 | 9:30 – 11:30 AM | JPL 207'],
		['• HCI: 9:30am - 11:30am @ JPL 207', 'HCI | 0 | 9:30 – 11:30 AM | JPL 207'],
		['1. HCI LAB 9:30am-11:30am', 'HCI | lab | 0 | 9:30 – 11:30 AM'],
		['HCI 9:30am-11:30am (LEC)', 'HCI | lec | 0 | 9:30 – 11:30 AM'],
		['HCI 9:30am-11:30am (Sir Cruz)', 'HCI | 0 | 9:30 – 11:30 AM'],
		['9:30am - 11:30am HCI (Mac Lab)', 'HCI | 0 | 9:30 – 11:30 AM | Mac Lab'],
		['9:30am - 11:30am - HCI - JPL 207', 'HCI | 0 | 9:30 – 11:30 AM | JPL 207'],
		['9:30am-11:30am MATH 3C JPL 207', 'MATH 3C | 0 | 9:30 – 11:30 AM | JPL 207'],
		['IT 12 Networking 9:30am-11:30am TH 204', 'IT 12 | Networking | 0 | 9:30 – 11:30 AM | TH 204'],
		['FS - 9:30am-11:30am', 'FS | 0 | 9:30 – 11:30 AM'],
		['MATH M - 9:30am-11:30am', 'MATH M | 0 | 9:30 – 11:30 AM'],
		['HCI 9:30-11:30', 'HCI | 0 | 9:30 – 11:30 AM | missing-ampm/start'],
		['HCI 2A 9-11', 'HCI 2A | 0 | 9:00 – 11:00 AM | missing-ampm/start'],
		['HCI 9-11', 'HCI | 0 | 9:00 – 11:00 AM | missing-ampm/start'],
		['IT 12 Tue 9:30am-11:30am', 'IT 12 | 1 | 9:30 – 11:30 AM']
	])('reads %s under Monday', (row, expected) => {
		expect(read(`Monday\n${row}`)).toEqual([expected]);
	});

	it('gives the day to rows of a table', () => {
		const text =
			'Monday\nSubject\tTime\tRoom\nHCI\t9:30-11:30 AM\tR1\nTuesday\nRPH\t1:00-2:30 PM\tR2';
		expect(read(text)).toEqual(['HCI | 0 | 9:30 – 11:30 AM | R1', 'RPH | 1 | 1:00 – 2:30 PM | R2']);
	});

	it('asks about the code when a subject is too long to be one, and keeps it as the name', () => {
		const { meetings, leftovers } = parse('Monday\nHuman Computer Interaction - 9:30am to 11:30am');
		expect(meetings).toEqual([]);
		expect(leftovers).toMatchObject([
			{
				reason: 'time-no-code',
				drafts: [{ code: '', name: 'Human Computer Interaction', days: [0], start: 570 }]
			}
		]);
	});

	it('asks for the day under a heading it cannot read, and never uses the day before', () => {
		expect(read('Monday\nHCI 9:30am-11:30am\nTeusday\nRPH 1:00pm-2:30pm')).toEqual([
			'HCI | 0 | 9:30 – 11:30 AM',
			'RPH | 1:00 – 2:30 PM | unread/days'
		]);
	});

	it('leaves a day on a line of its own alone when it belongs to one class', () => {
		// The day stands after its time, so it says nothing about the class below
		const after = read('IT 1 9:00-10:00 AM\nMon\nIT 2 10:00-11:00 AM\nTue');
		expect(after).toEqual([
			'IT 1 | 9:00 – 10:00 AM | unread/days',
			'IT 2 | 10:00 – 11:00 AM | unread/days'
		]);
	});
});

describe('a subject number beside a time', () => {
	it.each([
		['IT 12 - 9:30am to 11:30am MW', 'IT 12 | 02 | 9:30 – 11:30 AM'],
		['Math 4 - 2:30pm - 5:30pm F', 'Math 4 | 4 | 2:30 – 5:30 PM'],
		['IT 301 - 9:30am to 11:30am MW', 'IT 301 | 02 | 9:30 – 11:30 AM']
	])('is not taken for a time in %s', (row, expected) => {
		expect(read(row)).toEqual([expected]);
	});
});

it('keeps the name of a lab as the room, with the day in the row', () => {
	expect(read('IT 12 MW 9:30am-11:30am (CISCO LAB)')).toEqual([
		'IT 12 | 02 | 9:30 – 11:30 AM | CISCO LAB'
	]);
	expect(read('IT 12 MW 9:30am-11:30am (LAB)')).toEqual(['IT 12 | lab | 02 | 9:30 – 11:30 AM']);
	expect(read('IT 12 MW 9:30am-11:30am (R204 LAB)')).toEqual([
		'IT 12 | lab | 02 | 9:30 – 11:30 AM | R204'
	]);
});

describe('dates and numbered days', () => {
	const exam = (...top: string[]) => ['TIME\tSUBJECT', ...top, '7:30-8:30 AM\tENGLISH'].join('\n');
	const flagged = 'ENGLISH | 7:30 – 8:30 AM | unread/days';

	it('takes two or more dates as day headings', () => {
		const text = 'October 18, 2022\nHCI 9:30am-11:30am\nOctober 19, 2022\nRPH 1:00pm-2:30pm';
		expect(read(text)).toEqual(['HCI | 1 | 9:30 – 11:30 AM', 'RPH | 2 | 1:00 – 2:30 PM']);
	});

	it('leaves a single date on top alone', () => {
		expect(read('October 18, 2022\nIT 301 MWF 9:00-10:00 AM')).toEqual([
			'IT 301 | 024 | 9:00 – 10:00 AM'
		]);
	});

	it.each([
		['DAY 1', 'OCTOBER 18, 2022'],
		['DAY1', 'October 18, 2022'],
		['DAY 1 - OCTOBER 18, 2022'],
		['DAY1\tOCTOBER 18, 2022']
	])('gives the weekday of the date with %s %s', (...top) => {
		expect(read(exam(...top))).toEqual(['ENGLISH | 1 | 7:30 – 8:30 AM']);
	});

	it('never keeps the day of Day 1 for a Day 2 whose date cannot be read', () => {
		const text = exam('DAY 1', 'OCTOBER 18, 2022') + '\nDAY 2\n19 OCTOBER\n9:00-10:00 AM\tMATH';
		expect(read(text)).toEqual([
			'ENGLISH | 1 | 7:30 – 8:30 AM',
			'MATH | 9:00 – 10:00 AM | unread/days'
		]);
	});

	it('gives no day to Day 1 alone', () => {
		expect(read(exam('DAY 1'))).toEqual([flagged]);
	});

	it('takes the day of a line such as Date: 24-12-2026 (Thursday)', () => {
		expect(read('Date: 24-12-2026 (Thursday)\nHCI 9:30am-11:30am')).toEqual([
			'HCI | 3 | 9:30 – 11:30 AM'
		]);
	});

	it('does not take the day something was printed', () => {
		expect(read('Date printed: Thursday\nIT 1 9:30am-11:30am')).toContain(
			'IT 1 | 9:30 – 11:30 AM | unread/days'
		);
	});

	it('asks about a heading that was hard to see in a photo', () => {
		const line = (text: string, unclear?: string[]) => ({
			source: 'photo' as const,
			cells: [{ text }],
			...(unclear && { unclear })
		});
		const { meetings } = parseSchedule([line('Monday', ['Monday']), line('HCI 9:30am-11:30am')]);
		expect(meetings).toMatchObject([
			{ days: [0], flags: [{ kind: 'unclear', field: 'days', raw: 'Monday' }] }
		]);
	});
});
