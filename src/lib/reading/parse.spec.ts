import { describe, expect, it } from 'vitest';
import { formatRange } from '../schedule/format.ts';
import { savedStateSchema } from '../schedule/schema.ts';
import { linesFromText } from './lines.ts';
import { detectContext, parseSchedule } from './parse.ts';

const parse = (text: string, limit?: number) => parseSchedule(linesFromText(text), limit);

/** One line per class: code, type, days, time, room, then its doubts */
const read = (text: string) =>
	parse(text).meetings.map((m) => {
		const time = m.start !== null && m.end !== null ? formatRange(m.start, m.end) : '';
		const flags = m.flags.map((flag) => `${flag.kind}/${flag.field}`).join(' ');
		return [m.code, m.type, m.noSetTime ? 'no set time' : m.days?.join(''), time, m.room, flags]
			.filter(Boolean)
			.join(' | ');
	});
const names = (text: string) => parse(text).meetings.map((m) => m.name);

describe('the reading rules', () => {
	it('case 24: numbers under a days header', () => {
		expect(read('Subject\tDays\tTime\nIT 1\t1,3\t1:30-4:00')).toEqual([
			'IT 1 | 02 | 1:30 – 4:00 PM | ambiguous-day/days missing-ampm/start'
		]);
	});

	it('case 38: begin and end columns', () => {
		expect(read('Code\tDay\tBegin\tEnd\nIT 1\tWS\t730\t900')).toEqual([
			'IT 1 | 25 | 7:30 – 9:00 AM | missing-ampm/start'
		]);
	});

	it('case 55: a code that looks like Saturday', () => {
		const text = 'SA 101 Systems Admin W 1:00-3:00 PM';
		expect(read(text)).toEqual(['SA 101 | 2 | 1:00 – 3:00 PM']);
		expect(names(text)).toEqual(['Systems Admin']);
	});

	it('cases 56 and 57: no set time', () => {
		expect(read('NSTP 1 TBA TBA TBA')).toEqual(['NSTP 1 | no set time | TBA']);
		expect(read('FIEL001 FIELD STUDY 1 1 1.0 - -')).toEqual(['FIEL001 | no set time']);
	});

	it('case 58: a time with an empty day', () => {
		const text = 'Code\tType\tDay\tTime\nEduc 01\tLEC\t\t09:00AM-10:30AM';
		expect(read(text)).toEqual(['Educ 01 | lec | 9:00 – 10:30 AM | unread/days']);
	});

	it('case 59: a lab on the next line', () => {
		expect(read('CS 1 LEC Su 1-3PM\nLAB Sa 10:30AM-1:30PM')).toEqual([
			'CS 1 | lec | 6 | 1:00 – 3:00 PM',
			'CS 1 | lab | 5 | 10:30 AM – 1:30 PM'
		]);
	});

	it.each(['A.Y. 2025-2026 1st Semester', 'Print Time: 1:28:53PM', 'Total Units 20  44 / 40  3/0'])(
		'cases 60 to 62: ignores %s',
		(text) => {
			expect(parse(text)).toEqual({ meetings: [], leftovers: [], ignoredCount: 1, layout: 'none' });
		}
	);

	it('case 63: a code with no schedule', () => {
		const { meetings, leftovers } = parse('IT 301 Info Assurance 3.0');
		expect(meetings).toEqual([]);
		expect(leftovers).toMatchObject([
			{ reason: 'code-no-time', drafts: [{ code: 'IT 301', name: 'Info Assurance' }] }
		]);
	});

	it('case 64: a weekly grid', () => {
		const grid = 'Time\tMon\tTue\tWed\n7:00-8:00\tIT 1\t\tIT 1\n8:00-9:00\t\tIT 2\t';
		expect(parse(grid)).toMatchObject({ meetings: [], leftovers: [], layout: 'grid' });
	});

	it('case 65: one 12-hour packed time makes the others doubtful', () => {
		expect(read('IT 1 T 0730-0900\nIT 2 W 0130-0300')).toEqual([
			'IT 1 | 1 | 7:30 – 9:00 AM | missing-ampm/start',
			'IT 2 | 2 | 1:30 – 3:00 PM | missing-ampm/start'
		]);
	});
});

it('leaves the section out of the name', () => {
	const text = 'EEE 118-A Circuits TTh 1:00-2:30PM\nIT 3 Networking BSIT-3A F 1-2PM';
	expect(names(text)).toEqual(['Circuits', 'Networking']);
});

describe('joining rows', () => {
	it('never joins a subject without digits to the class above', () => {
		const same = parse('IT 1 MWF 7-8AM\nRIZAL MWF 8-9AM');
		expect(same.meetings.map((m) => m.code)).toEqual(['IT 1']);
		expect(same.leftovers).toMatchObject([
			{ reason: 'time-no-code', drafts: [{ code: '', days: [0, 2, 4], start: 480 }] }
		]);
		const apart = parse('IT 1 MWF 7-8AM\nRIZAL\nMWF 8-9AM');
		expect(apart.meetings.map((m) => m.code)).toEqual(['IT 1']);
		expect(apart.leftovers).toHaveLength(1);
	});

	it.each(['SECRET', 'SECURITY', 'LABOR', 'BSTAT 1', 'LECT', 'PE'])(
		'does not take %s for a section or type',
		(code) => {
			const { meetings, leftovers } = parse(`IT 1 MWF 7-8AM\n${code} MWF 9-10AM`);
			expect(meetings.map((m) => m.code)).toEqual(['IT 1']);
			expect(leftovers).toHaveLength(1);
		}
	);

	it('flags codes and times that stand on lines of their own', () => {
		expect(read('IT 1 Networking\nMWF 7-8AM R1\nIT 2 Databases\nTTh 7-8AM R2')).toEqual([
			'IT 1 | 024 | 7:00 – 8:00 AM | R1 | pairing/days',
			'IT 2 | 13 | 7:00 – 8:00 AM | R2 | pairing/days'
		]);
	});

	it('does not carry a class over a line it could not read', () => {
		const text = 'IT 1 MWF 7-8AM\nRIZAL TTh 8-9AM\nF 1-2PM R2';
		expect(parse(text).meetings).toHaveLength(1);
		expect(parse(text).leftovers).toHaveLength(2);
	});

	it('keeps classes past the limit as unread lines', () => {
		const text = Array.from({ length: 8 }, (_, i) => `IT ${i + 1} M 8-9AM`).join('\n');
		const { meetings, leftovers } = parse(text, 5);
		expect(meetings).toHaveLength(5);
		expect(leftovers.map((line) => line.reason)).toEqual(Array(3).fill('list-full'));
		expect(leftovers[0]!.drafts[0]!.code).toBe('IT 6');
	});
});

describe('columns', () => {
	const header = 'Code\tDescriptive Title\tUnits\tSection\tDays\tTime\tRoom\tInstructor';

	it('takes each field from its column, and drops the teacher', () => {
		const text = `${header}\nIT 301\tNetworking 2\t3.0\tBSIT-3A\tTTH\t1:00-2:30 PM\tR204\tDela Cruz, Juan`;
		const { meetings } = parse(text);
		expect(meetings).toHaveLength(1);
		expect(meetings[0]).toMatchObject({
			code: 'IT 301',
			name: 'Networking 2',
			days: [1, 3],
			start: 780,
			end: 870,
			room: 'R204',
			flags: []
		});
		expect(JSON.stringify(parse(text))).not.toContain('Cruz');
	});

	it('accepts a code without digits, and skips a repeated header', () => {
		const text = `${header}\nRIZAL\tLife of Rizal\t3\tA\tF\t1-4PM\tLR1\t\n${header}\nIT 1\tIntro\t3\tA\tM\t8-9AM\t\t`;
		expect(read(text)).toEqual(['RIZAL | 4 | 1:00 – 4:00 PM | LR1', 'IT 1 | 0 | 8:00 – 9:00 AM']);
	});

	it('gives a row with no code to the class above', () => {
		const text = `${header}\nIT 1\tIntro\t2\tA\tM\t8-9AM\tR1\t\n\t\t1\tA\tF\t7-10AM\tCL1\t`;
		expect(read(text)).toEqual([
			'IT 1 | 0 | 8:00 – 9:00 AM | R1',
			'IT 1 | 4 | 7:00 – 10:00 AM | CL1'
		]);
	});

	it('joins a long name that goes on in the next row', () => {
		const text = `${header}\nIT 1\tInformation Assurance\t3\tA\tM\t8-9AM\tR1\t\n\tand Security\t\t\t\t\t\t`;
		expect(names(text)).toEqual(['Information Assurance and Security']);
	});

	it('reads one schedule column that holds everything', () => {
		const text = 'Subject\tDescription\tSchedule\nIT 1\tIntro\tTTh 1-2:30PM R204';
		expect(read(text)).toEqual(['IT 1 | 13 | 1:00 – 2:30 PM | R204']);
	});

	it('flags a day or time it cannot read instead of leaving it out', () => {
		const text = 'Code\tDay\tTime\nIT 1\tXYZ\t8-9AM\nIT 2\tM\tmorning';
		expect(read(text)).toEqual([
			'IT 1 | 8:00 – 9:00 AM | unread/days',
			'IT 2 | 0 | unread/start unread/end'
		]);
	});

	it('takes TBA in both columns as no set time, and in one as unread', () => {
		const text = 'Code\tDay\tTime\tRoom\nNSTP 1\tTBA\tTBA\tTBA\nIT 1\tSAT\tTBA\tR1';
		expect(read(text)).toEqual([
			'NSTP 1 | no set time | TBA',
			'IT 1 | 5 | R1 | unread/start unread/end'
		]);
	});

	it('lines up columns parted by spaces', () => {
		const text =
			'Code      Title            Days   Time            Room\nIT 301    Networking 2     TTh    1:00-2:30 PM    R204';
		expect(read(text)).toEqual(['IT 301 | 13 | 1:00 – 2:30 PM | R204']);
		expect(names(text)).toEqual(['Networking 2']);
	});
});

it('sees TH beside H, and S beside Sat, anywhere in the text', () => {
	const lines = linesFromText('SA 101 Admin MH 8-9AM\nIT 1 TH 8-9AM\nIT 2 S 1-2PM');
	expect(detectContext(lines)).toEqual({ usesH: true, usesSat: false, packed12: false });
	expect(detectContext(linesFromText('IT 1 Sat 8-9AM')).usesSat).toBe(true);
});

it('always gives classes that can be saved', () => {
	const long = 'X'.repeat(90);
	const texts = [
		`Code\tTitle\tDay\tTime\tRoom\n${long}\t${long}\tMM\t8-9\t${long}`,
		`IT 1 ${long} F 8-9 R1/R2/R3`,
		'IT 1 MWF 11AM-12AM\nIT 2 F 2PM-1PM\nIT 3 T 0830-100'
	];
	for (const text of texts) {
		const { meetings, leftovers } = parse(text);
		expect(meetings.length).toBeGreaterThan(0);
		const drafts = leftovers.flatMap((line) => line.drafts.map((d, i) => ({ ...d, id: `d${i}` })));
		const state = {
			version: 1,
			meetings: [...meetings, ...drafts],
			colors: {},
			style: 'minimal',
			label: '',
			unreadCount: 0,
			confirmedKey: null
		};
		expect(savedStateSchema.safeParse(state).error).toBeUndefined();
	}
});

it('reads a very long paste quickly', () => {
	const junk = `${'TTh 1-2 / A '.repeat(400)}\n`.repeat(20);
	const start = performance.now();
	parse(junk);
	parse(' '.repeat(50_000) + 'x');
	parse('M'.repeat(50_000));
	expect(performance.now() - start).toBeLessThan(2000);
});

/** One line per class: code, name, days, time, room, then its doubts */
const full = (result: ReturnType<typeof parseSchedule>) =>
	result.meetings.map((m) => {
		const time = m.start !== null && m.end !== null ? formatRange(m.start, m.end) : '';
		const flags = m.flags.map((flag) => `${flag.kind}/${flag.field}`).join(' ');
		return [m.code, m.name, m.days?.join(''), time, m.room, flags].filter(Boolean).join(' | ');
	});
const tabbed = (...rows: string[][]) => rows.map((row) => row.join('\t')).join('\n');

describe('a student portal', () => {
	const row = (
		id: string,
		subject: string,
		from: string,
		to: string,
		days: string,
		room: string
	) => [id, 'BSIT II-A', subject, from, to, days, room, ''];
	const more = (days: string, room: string) => ['', '', '', '07:00a', '10:00a', days, room, ''];
	const rows = [
		row(
			'512015',
			'GEC-RPH - Readings in Philippine History',
			'14:30:00',
			'16:00:00',
			'MW',
			'JPL 207'
		),
		row('512012', 'IT 11*** - Networking 2', '07:00:00', '09:00:00', 'T', 'CISCOLAB'),
		more('TH', 'SHL-LAB Cisco'),
		row('512010', 'COMP 5*** - Information Management', '07:00:00', '09:00:00', 'M', 'JPL 207'),
		more('W', 'N/A'),
		row('512014', 'IT 14*** - Capstone Project 1', '16:30:00', '19:30:00', 'T', 'TBA'),
		row('512017', 'MATH *4* - Differential Calculus', '14:00:00', '17:00:00', 'TH', 'TBA'),
		row(
			'512011',
			'IT 10*** - Human Computer Interaction (HCI)',
			'09:30:00',
			'11:30:00',
			'M',
			'JPL 207'
		),
		row(
			'512013',
			'IT 12 MT ELEC 3 - Interactive Multimedia Authoring',
			'09:30:00',
			'11:30:00',
			'T',
			'JPL 207'
		),
		row('512016', 'MATH 3C* - Probability and Statistics', '16:00:00', '17:30:00', 'MW', 'JPL 207'),
		row('512018', 'PE 4 - Team Sports and Recreation', '13:00:00', '15:00:00', 'T', 'LB GYM-A5')
	];
	const expected = [
		'GEC-RPH | Readings in Philippine History | 02 | 2:30 – 4:00 PM | JPL 207',
		'IT 11 | Networking 2 | 1 | 7:00 – 9:00 AM | CISCOLAB',
		'IT 11 | Networking 2 | 3 | 7:00 – 10:00 AM | SHL-LAB Cisco',
		'COMP 5 | Information Management | 0 | 7:00 – 9:00 AM | JPL 207',
		'COMP 5 | Information Management | 2 | 7:00 – 10:00 AM',
		'IT 14 | Capstone Project 1 | 1 | 4:30 – 7:30 PM | TBA',
		'MATH 4 | Differential Calculus | 3 | 2:00 – 5:00 PM | TBA',
		'IT 10 | Human Computer Interaction (HCI) | 0 | 9:30 – 11:30 AM | JPL 207',
		'IT 12 | Interactive Multimedia Authoring | 1 | 9:30 – 11:30 AM | JPL 207',
		'MATH 3C | Probability and Statistics | 02 | 4:00 – 5:30 PM | JPL 207',
		'PE 4 | Team Sports and Recreation | 1 | 1:00 – 3:00 PM | LB GYM-A5'
	];
	const short = ['CLASS CODE', 'BLOCK', 'SUBJECT', 'TIME', 'DAYS', 'ROOM', 'STATUS'];
	const wide = ['CLASS CODE', 'BLOCK', 'SUBJECT', 'TIME', '', 'DAYS', 'ROOM', 'STATUS'];
	/** As linesFromHtml gives them: a heading with colspan=2 leaves an empty cell */
	const html = (table: string[][]) =>
		parseSchedule(
			table.map((cells) => ({ source: 'html', cells: cells.map((text) => ({ text })) }))
		);

	it.each([
		['a heading one cell short', [short, ...rows]],
		['a blank heading cell', [wide, ...rows]],
		['no heading', rows]
	])('reads text with %s', (_, table) => {
		const result = parse(tabbed(...table));
		expect(full(result)).toEqual(expected);
		expect(result.leftovers).toEqual([]);
	});

	it.each([
		['colspan in the heading', [wide, ...rows]],
		['no heading', rows]
	])('reads a table with %s', (_, table) => {
		const result = html(table);
		expect(full(result)).toEqual(expected);
		expect(result.leftovers).toEqual([]);
	});

	it('reads the view of the staff, with no heading', () => {
		const staff = (...own: string[]) => [
			'BSIT III-A',
			own[0]!,
			'BSIT2023',
			...own.slice(1),
			'2026-07-28',
			'Open',
			'more...',
			'tally...'
		];
		const text = tabbed(
			staff('512054', 'COMP 6**', 'Applications Development', '07:00a', '09:00a', 'S', 'SHL-LAB 3'),
			staff('512055', 'IT 16***', 'Discrete Structures', '10:30a', '12:00p', 'TTH', 'JPL 207'),
			staff('512059', 'FL*', 'Foreign Language', '07:00a', '10:00a', 'W', 'TBA'),
			staff('512060', '*RIZAL', 'The Life and Works of Rizal', '11:30a', '02:30p', 'W', 'TBA'),
			staff('512061', 'PHYS 1****', 'Calculus-based Physics 1', '01:30p', '04:30p', 'S', 'JPL 207')
		);
		expect(full(parse(text))).toEqual([
			'COMP 6 | Applications Development | 5 | 7:00 – 9:00 AM | SHL-LAB 3 | ambiguous-day/days',
			'IT 16 | Discrete Structures | 13 | 10:30 AM – 12:00 PM | JPL 207',
			'FL | Foreign Language | 2 | 7:00 – 10:00 AM | TBA',
			'RIZAL | The Life and Works of Rizal | 2 | 11:30 AM – 2:30 PM | TBA',
			'PHYS 1 | Calculus-based Physics 1 | 5 | 1:30 – 4:30 PM | JPL 207 | ambiguous-day/days'
		]);
	});
});

describe('school programs', () => {
	it('reads a senior high program, without the teachers', () => {
		const text =
			'M/W/F\n' +
			tabbed(
				['PERIOD', 'NO. OF MINUTES', 'COURSE CODE', 'SUBJECTS', 'TEACHERS'],
				['7:20-8:20', '(60)', 'CORE', '21ST CENTURY LITERATURE FROM THE PHILIPPINES', 'PAT SAMPLE'],
				['9:20-9:50', '(20)', 'B R E A K T I M E'],
				['9:50-10:50', '(60)', 'APPLIED', 'EMPOWERMENT TECHNOLOGIES', 'LEE MOCK'],
				['TUESDAY'],
				['9:50-10:50', '(60)', '', 'HOMEROOM GUIDANCE', 'PAT SAMPLE']
			);
		const result = parse(text);
		expect(full(result)).toEqual([
			'21ST CENTURY | 21ST CENTURY LITERATURE FROM THE PHILIPPINES | 024 | 7:20 – 8:20 AM | missing-ampm/start',
			'EMPOWERMENT | EMPOWERMENT TECHNOLOGIES | 024 | 9:50 – 10:50 AM | missing-ampm/start',
			'HOMEROOM GUIDANCE | HOMEROOM GUIDANCE | 1 | 9:50 – 10:50 AM | missing-ampm/start'
		]);
		expect(JSON.stringify(result)).not.toMatch(/SAMPLE|MOCK/);
	});

	it('reads an exam schedule under its dates', () => {
		const text = tabbed(
			['TIME', 'NO. OF MINUTES', 'SUBJECT', 'TEACHER'],
			['DAY 1'],
			['OCTOBER 18, 2022'],
			['7:30-8:30 AM', '60', 'ENGLISH', 'MS. SAMPLE'],
			['RECESS'],
			['DAY 2'],
			['OCTOBER 19, 2022'],
			['1:00-2:00 PM', '60', 'FILIPINO', 'MR. MOCK']
		);
		const result = parse(text);
		expect(full(result)).toEqual(['ENGLISH | 1 | 7:30 – 8:30 AM', 'FILIPINO | 2 | 1:00 – 2:00 PM']);
		expect(result.leftovers).toEqual([]);
	});

	it('reads the routine of one day', () => {
		const text =
			'Date: 24-12-2026 (Thursday)\n' +
			tabbed(
				['S.N', 'Batches', 'Time', 'Subjects', "Teachers'", 'Room No'],
				['02', 'BBA 2nd Year', '08am-09am', 'Financial Management', 'A Sir', '03']
			);
		expect(full(parse(text))).toEqual(['Financial Management | 3 | 8:00 – 9:00 AM | 03']);
	});

	it('asks about a day written as a number', () => {
		const text = tabbed(
			['Subject', 'Day', 'Time'],
			['IT 301', 'Day 1', '9:00-10:00 AM'],
			['IT 302', 'day7', '9:00-10:00 AM']
		);
		expect(parse(text).meetings).toMatchObject([
			{ days: [0], flags: [{ kind: 'ambiguous-day', field: 'days', raw: 'Day 1' }] },
			{ days: [6], flags: [{ kind: 'ambiguous-day', field: 'days', raw: 'day7' }] }
		]);
	});

	it('never takes Day 1 for a code', () => {
		const { meetings } = parse('Day1\nDay1 9:00-10:00 AM');
		expect(meetings).toEqual([]);
	});

	it('asks about two long names that shorten to one code', () => {
		const text = tabbed(
			['Subject Title', 'Days', 'Time'],
			['General Mathematics and Statistics', 'MW', '9:00-10:00 AM'],
			['General Mathematics Laboratory Work', 'TTh', '9:00-10:00 AM']
		);
		const { meetings } = parse(text);
		expect(meetings.map((m) => m.code)).toEqual(['General Mathematics', 'General Mathematics']);
		for (const { flags } of meetings) {
			expect(flags).toMatchObject([{ kind: 'unread', field: 'code' }]);
		}
	});

	it('keeps one long word as the name, and asks for the code', () => {
		const text = tabbed(
			['Subject', 'Days', 'Time'],
			['Electroencephalographyandmore', 'MW', '9:00-10:00 AM']
		);
		expect(parse(text).meetings).toMatchObject([
			{ code: '', name: 'Electroencephalographyandmore', flags: [{ field: 'code' }] }
		]);
	});

	it('keeps CORE 101 as a code, and a subject called Break Dancing', () => {
		const text = tabbed(
			['Code', 'Description', 'Days', 'Time'],
			['CORE 101', 'Algebra', 'MW', '9:00-10:00 AM'],
			['PE 1', 'Break Dancing', 'F', '9:00-10:00 AM']
		);
		expect(full(parse(text))).toEqual([
			'CORE 101 | Algebra | 02 | 9:00 – 10:00 AM',
			'PE 1 | Break Dancing | 4 | 9:00 – 10:00 AM'
		]);
	});
});

describe('rows of a photo that were hard to see', () => {
	const line = (cells: string[], unclear?: string[]) => ({
		cells: cells.map((text) => ({ text })),
		source: 'photo' as const,
		...(unclear && { unclear })
	});
	const head = line(['Code', 'Days', 'Time', 'Room']);

	it('asks about a code in every row it counts for', () => {
		const { meetings } = parseSchedule([
			head,
			line(['IT 1+', 'M', '7:00-9:00 AM', 'JPL 207'], ['1+']),
			line(['', 'W', '7:00-10:00 AM', 'JPL 207']),
			line(['IT 20', 'T', '7:00-9:00 AM', 'JPL 207']),
			line(['', 'TH', '7:00-10:00 AM', 'JPL 207'])
		]);
		const asked = meetings.map(({ flags }) => flags.some(({ kind }) => kind === 'unclear'));
		expect(asked).toEqual([true, true, false, false]);
	});

	it('leaves over what is cut off below the table', () => {
		const { meetings, leftovers } = parseSchedule([
			head,
			line(['IT 20', 'T', '7:00-9:00 AM', 'JPL 207']),
			line(['Xl nhtc', 'T', '', 'D'], ['nhtc']),
			line(['T', 'D', '', ''])
		]);
		expect(meetings.map(({ code }) => code)).toEqual(['IT 20']);
		expect(leftovers).toHaveLength(2);
	});

	describe('a code that may end in a 5', () => {
		const asked = (codes: string[], source: 'photo' | 'text' = 'photo') => {
			const rows = codes.map((code) => ({
				...line([code, 'M', '7:00-9:00 AM', 'JPL 207']),
				...(source === 'text' && { source: undefined })
			}));
			const { meetings } = parseSchedule([head, ...rows] as Parameters<typeof parseSchedule>[0]);
			return meetings
				.filter(({ flags }) => flags.some(({ kind }) => kind === 'suspect-code'))
				.map(({ code, flags }) => `${code}: ${flags[0]!.options![0]!.code}`);
		};

		it.each([
			[['ITS', 'IT 1', 'PE 2'], ['ITS: IT 5']],
			[['ITS', 'IT1', 'PE2'], ['ITS: IT5']],
			[
				['ITS', 'ITS', 'IT 1'],
				['ITS: IT 5', 'ITS: IT 5']
			],
			[['IT 1S', 'IT 2'], ['IT 1S: IT 15']],
			// Science, Technology and Society is a real subject
			[['STS', 'IT 1', 'PE 2'], []],
			[['GEC-STS', 'IT 1', 'PE 2'], []],
			[['ETHICS', 'IT 1', 'PE 2'], []],
			// Here codes have no numbers
			[['CSS', 'NSTP', 'RIZAL', 'IT 1'], []],
			// Many were read wrong
			[
				['PES', 'ITS', 'FILS', 'CS 1'],
				['PES: PE 5', 'ITS: IT 5', 'FILS: FIL 5']
			],
			// Its lab was read right
			[['ITS', 'IT5', 'PE 2', 'GE 1'], ['ITS: IT5']],
			// The same 5, read twice
			[['IS 5S', 'IT 1', 'PE 2'], ['IS 5S: IS 5']]
		])('%j asks %j', (codes, expected) => {
			expect(asked(codes)).toEqual(expected);
		});

		it('is not asked about typed text', () => {
			expect(asked(['ITS', 'IT 1', 'PE 2'], 'text')).toEqual([]);
		});

		it('is one question when the code was also hard to see', () => {
			const { meetings } = parseSchedule([
				head,
				line(['ITS', 'M', '7:00-9:00 AM', 'JPL 207'], ['ITS']),
				line(['IT 1', 'T', '7:00-9:00 AM', 'JPL 207'])
			]);
			expect(meetings[0]!.flags.map(({ kind }) => kind)).toEqual(['suspect-code']);
		});
	});
});
