import { describe, expect, it } from 'vitest';
import { validate } from '../schedule/validate.ts';
import { readRow } from './row.ts';
import { PLAIN, type DocContext } from './types.ts';

const H = { usesH: true };
const at = (time: string) => {
	const [hour, minute] = time.split(':').map(Number);
	return hour! * 60 + minute!;
};

/** The day, time, room, type and doubts of each meeting, written the way the rules table has them */
function read(text: string, ctx: Partial<DocContext> = {}) {
	return readRow(text, { ...PLAIN, ...ctx }).meetings.map((m) => {
		const names = {
			'missing-ampm': 'ampm',
			'ambiguous-day': 'day',
			'suspect-time': 'time',
			'suspect-code': 'code',
			unclear: 'unclear'
		};
		return {
			days: m.days?.join('') ?? null,
			start: m.start,
			end: m.end,
			room: m.room ?? '',
			flags: m.flags
				.map((flag) => {
					if (flag.kind === 'unread') return `unread:${flag.field}`;
					return flag.kind === 'pairing' ? 'pair' : names[flag.kind];
				})
				.sort()
				.join(' '),
			...(m.type && { type: m.type })
		};
	});
}

const row = (
	days: string | null,
	start: string,
	end: string | null,
	flags = '',
	room = '',
	type?: string
) => ({
	days,
	start: at(start),
	end: end && at(end),
	room,
	flags,
	...(type && { type })
});

type Case = [id: number, text: string, expected: ReturnType<typeof row>[], ctx?: object];
// Cases 24 and 38 need columns, so they are in parse.spec.ts
const cases: Case[] = [
	[1, 'MWF 1:00-2:30 PM R204', [row('024', '13:00', '14:30', '', 'R204')]],
	[2, 'TTh 13:00-14:30', [row('13', '13:00', '14:30')]],
	[3, 'TTH 7:30-9:00', [row('13', '7:30', '9:00', 'ampm')]],
	[4, 'T/Th 1-2:30', [row('13', '13:00', '14:30', 'ampm')]],
	[5, 'Mon/Wed 11-1', [row('02', '11:00', '13:00', 'ampm')]],
	[6, 'M-W 9:00-10:00 AM', [row('02', '9:00', '10:00', 'day')]],
	[7, 'M-F 8:00-9:00 AM', [row('01234', '8:00', '9:00', 'day')]],
	[8, 'M-TH 9:30-11:00 AM', [row('03', '9:30', '11:00', 'day')]],
	[9, 'S 1-4PM', [row('5', '13:00', '16:00', 'day')]],
	[10, 'Sat 1-4PM', [row('5', '13:00', '16:00')]],
	[11, 'Sa 10:30AM-01:30PM', [row('5', '10:30', '13:30')]],
	[12, 'SU 8-11AM', [row('6', '8:00', '11:00')]],
	[13, 'TH 7:30-9:00 AM', [row('3', '7:30', '9:00')]],
	[14, 'TH 7:30-9:00 AM', [row('13', '7:30', '9:00', 'day')], H],
	[15, 'MH 12:00 PM-01:30 PM', [row('03', '12:00', '13:30')]],
	[16, 'MTh 1-2:30PM', [row('03', '13:00', '14:30')]],
	[17, 'MTH 1-2:30PM', [row('013', '13:00', '14:30', 'day')], H],
	[18, 'TThS 8-9AM', [row('135', '8:00', '9:00')]],
	[19, 'MTWThF 7AM-12PM', [row('01234', '7:00', '12:00')]],
	[20, 'MTWTHF 7-8AM', [row('01234', '7:00', '8:00')]],
	[21, 'MS 1-2:30PM EEEI 229', [row('05', '13:00', '14:30', '', 'EEEI 229')]],
	[22, 'MM 1-2:30PM', [row('0', '13:00', '14:30', 'day')]],
	[23, 'Th/M 9:00-10:30 AM', [row('03', '9:00', '10:30')]],
	[25, 'Daily 8-9AM', [row('01234', '8:00', '9:00', 'day')]],
	[26, 'W 12:00-1:00', [row('2', '12:00', '13:00', 'ampm')]],
	[27, 'W 11:30-1:00 PM', [row('2', '11:30', '13:00')]],
	[28, 'W 10:00-1:00PM', [row('2', '10:00', '13:00')]],
	[29, 'W 7:30AM-9:00AM', [row('2', '7:30', '9:00')]],
	[30, 'W 7:30AM-9:00', [row('2', '7:30', '9:00')]],
	[31, 'W 6-9', [row('2', '18:00', '21:00', 'ampm')]],
	[32, 'F 8-5', [row('4', '8:00', '17:00', 'ampm')]],
	[33, 'T 730-900', [row('1', '7:30', '9:00', 'ampm')]],
	[34, 'T 0730-0900', [row('1', '7:30', '9:00')]],
	[35, 'T 0130-0300', [row('1', '13:30', '15:00', 'ampm')]],
	[36, 'T 0830-100', [row('1', '8:30', null, 'unread:end')]],
	[37, 'T 1700-200', [row('1', '17:00', null, 'unread:end')]],
	[39, 'H 1:00 PM 4:00 PM L107', [row('3', '13:00', '16:00', '', 'L107')]],
	[40, 'W 9:00 AM – 12:00 NN', [row('2', '9:00', '12:00')]],
	[41, 'W 10:30-12NN', [row('2', '10:30', '12:00')]],
	[42, 'T 12:30 NN – 6:30 PM', [row('1', '12:30', '18:30')]],
	[43, 'F 9PM-12MN', [row('4', '21:00', '24:00')]],
	[44, 'MWF 11:00AM - 12: 00AM', [row('024', '11:00', '12:00', 'time')]],
	[45, 'F 9:00 AM to 12:00 PM', [row('4', '9:00', '12:00')]],
	[46, 'TTh1:00-2:30PM', [row('13', '13:00', '14:30')]],
	[47, 'F 2:00 PM-1:00 PM', [row('4', '14:00', '13:00')]],
	[48, 'F 7:30-7:45 AM', [row('4', '7:30', '7:45')]],
	[
		49,
		'TTh 1-2:30 / F 7-10  R204/CL2',
		[row('13', '13:00', '14:30', 'ampm', 'R204'), row('4', '7:00', '10:00', 'ampm', 'CL2')]
	],
	[
		50,
		'TTh 1-2:30PM / F 7-10AM  R204',
		[row('13', '13:00', '14:30', 'pair', 'R204'), row('4', '7:00', '10:00', 'pair', 'R204')]
	],
	[
		51,
		'T/W 10-1130/1-230',
		[row('1', '10:00', '11:30', 'ampm pair'), row('2', '13:00', '14:30', 'ampm pair')]
	],
	[
		52,
		'T 4-6PM lec EEEI 123; Th 4-7PM lab EEEI 123',
		[
			row('1', '16:00', '18:00', '', 'EEEI 123', 'lec'),
			row('3', '16:00', '19:00', '', 'EEEI 123', 'lab')
		]
	],
	[53, '06:00 PM-07:30 PM MH MH 306', [row('03', '18:00', '19:30', '', 'MH 306')]],
	[54, 'MWF 8-9AM MWF-201', [row('024', '8:00', '9:00', '', 'MWF-201')]],
	[65, 'T 0730-0900', [row('1', '7:30', '9:00', 'ampm')], { packed12: true }]
];

describe('the reading rules', () => {
	it.each(cases)('case %i: %s', (_, text, expected, ctx) => {
		expect(read(text, ctx)).toEqual(expected);
	});

	it.each([
		['F 8-5', 'unusual-time'],
		['F 9PM-12MN', 'unusual-time'],
		['F 2:00 PM-1:00 PM', 'invalid-range'],
		['F 7:30-7:45 AM', 'unusual-time'],
		['T 12:30 NN - 6:30 PM', undefined]
	])('%s is judged as %s once it is a class', (text, kind) => {
		const [meeting] = readRow(text).meetings;
		const issues = validate([{ ...meeting!, id: 'a', code: 'IT 1', flags: [] }], 0);
		expect(issues[0]?.kind).toBe(kind);
	});
});

describe('other ways of writing a row', () => {
	it.each([
		['Mon Wed Fri 8:00 a.m. - 9:00 a.m.', [row('024', '8:00', '9:00')]],
		['M W F 8:00AM-9:00AM', [row('024', '8:00', '9:00')]],
		['Tues & Thurs 1:00pm to 2:30pm Rm. 204', [row('13', '13:00', '14:30', '', 'Rm. 204')]],
		['MoWe 10:00AM - 11:30AM', [row('02', '10:00', '11:30')]],
		['mwf 8-9am', [row('024', '8:00', '9:00')]],
		['8:00 AM-9:00 AM', [row(null, '8:00', '9:00', 'unread:days')]],
		['TBA 8:00-9:00 AM', [row(null, '8:00', '9:00', 'unread:days')]],
		[
			'T 1-2PM R204 / Th 3-4PM',
			[row('1', '13:00', '14:00', '', 'R204'), row('3', '15:00', '16:00', 'unread:room')]
		],
		[
			'LEC T 1-2PM R1 LAB F 7-10AM R2',
			[row('1', '13:00', '14:00', '', 'R1', 'lec'), row('4', '7:00', '10:00', '', 'R2', 'lab')]
		],
		['TTh 10-11:30AM/F 1-2PM', [row('13', '10:00', '11:30'), row('4', '13:00', '14:00')]],
		['MWF 8-9AM R204/CL2', [row('024', '8:00', '9:00', 'pair', 'R204/CL2')]],
		['MWF 8-9AM Bldg 3 Rm 204', [row('024', '8:00', '9:00', '', 'Bldg 3 Rm 204')]],
		['MWF 8-9AM BSIT-3A R204', [row('024', '8:00', '9:00', '', 'R204')]],
		['MWF 8-9AM Online', [row('024', '8:00', '9:00', '', 'Online')]]
	])('%s', (text, expected) => {
		expect(read(text)).toEqual(expected);
	});

	it('flags a section letter that could be the day', () => {
		expect(read('F 8:00-9:00 AM TTh')).toEqual([row('13', '8:00', '9:00', 'day')]);
	});

	it('flags days that belong to no time', () => {
		expect(read('MWF 8:00-9:00 AM R1 TTh')[0]).toMatchObject({ days: '024', flags: 'day' });
	});

	it('does not take a year and section for a time', () => {
		expect(read('3.0 BSIT 2-1 M/TH 7:30AM-9:00AM')).toEqual([row('03', '7:30', '9:00')]);
	});

	it('flags a day that could be part of a room', () => {
		expect(read('9:00-10:00 AM TH 204')[0]).toMatchObject({ days: '3', flags: 'day' });
	});

	it('keeps the days when the time is not set, and says what is missing', () => {
		expect(read('SAT TBA')).toEqual([
			{ days: '5', start: null, end: null, room: '', flags: 'unread:end unread:start' }
		]);
	});

	it.each(['2025-2026', 'Print Time: 1:28:53PM', '44 / 40  3/0', 'T204', 'MWF-201', 'BSIT 3-1'])(
		'finds no time in %s',
		(text) => {
			expect(read(text)).toEqual([]);
		}
	);

	it('offers the other readings', () => {
		const options = (text: string, ctx: Partial<DocContext> = {}) =>
			readRow(text, { ...PLAIN, ...ctx }).meetings[0]!.flags[0]!.options;
		expect(options('W 6-9')).toEqual([{ start: 360, end: 540 }]);
		expect(options('W 1-2:30')).toBeUndefined();
		expect(options('M-W 9-10AM')).toEqual([{ days: [0, 1, 2] }]);
		expect(options('M-F 9-10AM')).toEqual([{ days: [0, 4] }]);
		expect(options('TH 9-10AM', H)).toEqual([{ days: [3] }]);
		expect(options('S 9-10AM')).toEqual([{ days: [6] }]);
		expect(options('S 9-10AM', { usesSat: true })).toEqual([{ days: [5] }]);
		expect(options('MWF 11AM-12AM')).toEqual([{ end: 1440 }]);
	});
});
