import { describe, expect, it } from 'vitest';
import { parseSchedule } from '../reading/parse.ts';
import type { Gray, Stroke } from './pixels.ts';
import { blocksOf, weakBlocks, weakTimes, weekFromWords } from './week.ts';
import type { Word } from './words.ts';

/** Writing at a place. Each letter is 10 wide, and the writing 20 high. */
const at = (x: number, y: number, text: string, confidence = 95): Word[] => {
	let x0 = x;
	return text.split(' ').map((piece) => {
		const word = { text: piece, confidence, x0, y0: y, x1: x0 + piece.length * 10, y1: y + 20 };
		x0 = word.x1 + 8;
		return word;
	});
};
const paper = (paint: (x: number, y: number) => number = () => 255): Gray => {
	const [width, height] = [1000, 900];
	const data = new Uint8ClampedArray(width * height);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) data[y * width + x] = paint(x, y);
	return { width, height, data };
};
const read = (words: Word[], tone = paper(), strokes: Stroke[] = [], down: number[] = []) => {
	const lines = weekFromWords(words, { tone, strokes, down });
	return lines && parseSchedule(lines);
};

describe('cards below the days', () => {
	const head = [...at(0, 0, 'MONDAY'), ...at(300, 4, 'TUESDAY'), ...at(600, 0, 'WEDNESDAY')];
	const card = (x: number, y: number, ...texts: string[]) =>
		texts.flatMap((text, i) => at(x, y + i * 38, text));

	it('gives every class the day above it', () => {
		const result = read([
			...head,
			...card(20, 100, '7:00 AM - 10:00 AM', 'BACTERIOLOGY', 'Mabini 205 - Lab'),
			...card(320, 100, '7:00 AM - 10:00 AM', 'HP & CYTOLOGY', 'Malvar B'),
			...card(320, 300, '2:00 PM - 5:00 PM', 'CLIN CHEM', 'Mabini 209'),
			...card(620, 300, '10:30 AM - 1:30 PM', 'AUBF', 'Mabini 209')
		])!;
		expect(result.leftovers).toEqual([]);
		expect(result.meetings).toMatchObject([
			{ code: 'BACTERIOLOGY', days: [0], start: 420, end: 600, room: 'Mabini 205', type: 'lab' },
			{ code: 'HP & CYTOLOGY', days: [1], start: 420, room: 'Malvar B', flags: [] },
			{ code: 'CLIN CHEM', days: [1], start: 840, room: 'Mabini 209' },
			{ code: 'AUBF', days: [2], start: 630, end: 810 }
		]);
	});

	it('asks about a card that was hard to see', () => {
		const words = [
			...head,
			...card(20, 100, '7:00 AM - 10:00 AM', 'AUBF', 'Mabini 205'),
			...card(320, 100, '7:00 AM - 10:00 AM', 'AUBF', 'Mabini 205')
		];
		words.find(({ text }) => text === 'AUBF')!.confidence = 40;
		expect(read(words)!.meetings).toMatchObject([{ flags: [{ kind: 'unclear' }] }, { flags: [] }]);
	});

	it('knows short rooms below a code', () => {
		const time = '7:00 AM - 10:00 AM';
		const { meetings } = read([
			...head,
			...card(20, 100, time, 'IT 11', 'LAB 5'),
			...card(320, 100, time, 'PE 4', 'GYM'),
			...card(620, 100, time, 'GEC 1', 'B 2'),
			...card(620, 300, '1:00 PM - 3:00 PM', 'NSTP', 'CAS')
		])!;
		expect(meetings.map(({ code, room }) => [code, room])).toEqual([
			['IT 11', 'LAB 5'],
			['PE 4', 'GYM'],
			['GEC 1', 'B 2'],
			['NSTP', 'CAS']
		]);
	});

	it('knows short rooms below codes of which some have no number', () => {
		const time = '7:00 AM - 10:00 AM';
		const { meetings } = read([
			...head,
			...card(20, 100, time, 'IT 11', 'LAB 5'),
			...card(320, 100, time, 'NSTP', 'CAS'),
			...card(620, 100, time, 'GEC-STS', 'B 2')
		])!;
		expect(meetings.map(({ code, room }) => [code, room])).toEqual([
			['IT 11', 'LAB 5'],
			['NSTP', 'CAS'],
			['GEC-STS', 'B 2']
		]);
	});

	it('takes short names below a code for names', () => {
		const time = '7:00 AM - 10:00 AM';
		const { meetings } = read([
			...head,
			...card(20, 100, time, 'IT 11', 'NETWORKS 2'),
			...card(320, 100, time, 'PE 4', 'DANCE'),
			...card(620, 100, time, 'GEC 1', 'ETHICS')
		])!;
		expect(meetings.map(({ name, room }) => [name, room ?? null])).toEqual([
			['NETWORKS 2', null],
			['DANCE', null],
			['ETHICS', null]
		]);
	});

	it('strips marks around the writing, and a bracket without its other half', () => {
		const { meetings } = read([
			...head,
			...card(20, 100, '7:00 AM - 10:00 AM', '(AUBF', '— Online)'),
			...card(320, 100, '7:00 AM - 10:00 AM', '*CLIN CHEM', '(Online)'),
			...card(620, 100, '7:00 AM - 10:00 AM', '- HP & CYTOLOGY', 'Room 12 |')
		])!;
		expect(meetings).toMatchObject([
			{ code: 'AUBF', room: 'Online' },
			{ code: 'CLIN CHEM', room: 'Online' },
			{ code: 'HP & CYTOLOGY', room: 'Room 12' }
		]);
	});

	it('joins a name that takes several lines, and keeps a short one as its code', () => {
		const { meetings } = read([
			...head,
			...card(20, 100, '7:00 AM - 10:00 AM', 'Understanding', 'the Self', 'CM RM 13604'),
			...card(320, 100, '7:00 AM - 10:00 AM', 'Art Appre-', 'ciation', 'Animo Center'),
			...card(320, 400, '1:00 PM - 2:00 PM', 'NSTP 1', '10706'),
			...card(620, 100, '7:00 AM - 10:00 AM', 'Intro HI', '8603-A')
		])!;
		expect(meetings).toMatchObject([
			{ code: 'Understanding', name: 'Understanding the Self', room: 'CM RM 13604' },
			{ code: 'Art Appreciation', room: 'Animo Center' },
			{ code: 'NSTP 1', room: '10706' },
			{ code: 'Intro HI', room: '8603-A' }
		]);
		expect(meetings[1]!.name).toBeUndefined();
	});

	it('asks about a first line that is no code, where the others have one', () => {
		const { meetings } = read([
			...head,
			...card(20, 100, '7:00 AM - 10:00 AM', 'GEC 108', 'Ethics', 'Rm 203'),
			...card(320, 100, '7:00 AM - 10:00 AM', 'GEC ART', 'Art Appreciation', 'Rm 203'),
			...card(620, 100, '7:00 AM - 10:00 AM', 'GEC w7', 'Science', 'Rm 203')
		])!;
		expect(meetings).toMatchObject([
			{ code: 'GEC 108', name: 'Ethics', flags: [] },
			{ code: 'GEC ART', name: 'Art Appreciation', flags: [] },
			{ code: 'GEC w7', name: 'Science', flags: [{ kind: 'unclear', field: 'code' }] }
		]);
	});

	it('leaves other pictures to the list', () => {
		expect(read([...at(0, 0, 'Code'), ...at(300, 0, 'Days'), ...at(600, 0, 'Time')])).toBeNull();
		expect(read(head)).toBeNull();
		expect(read([])).toBeNull();
	});
});

describe('blocks in a weekly grid', () => {
	const head = [...at(200, 0, 'Monday'), ...at(500, 0, 'Tuesday'), ...at(800, 0, 'Wednesday')];
	/** Rows of 60 for half an hour each, from 7:00 at a height of 60 */
	const top = (hours: number) => 60 + (hours - 7) * 120;
	const blocks = [
		{ x: 150, from: 7, to: 8.5 },
		{ x: 150, from: 8.5, to: 12 },
		{ x: 450, from: 10, to: 13.5 }
	];
	const tone = paper((x, y) => {
		const block = blocks.find((b) => x > b.x && x < b.x + 280 && y >= top(b.from) && y < top(b.to));
		if (!block) return Math.floor(y / 60) % 2 ? 255 : 243;
		return y < top(block.from) + 3 || y >= top(block.to) - 3 ? 0 : 190;
	});
	const texts = [
		...at(180, 85, 'ECJE 4'),
		...at(180, 113, 'Research Methods'),
		...at(180, 141, 'MAF 205'),
		...at(180, 400, 'GEC ART'),
		...at(180, 428, 'SHL 410'),
		...at(480, 600, 'FS 11'),
		...at(480, 628, 'Forensic'),
		...at(480, 656, 'MAF 103')
	];
	const clock = (hours: number) =>
		`${Math.floor((hours + 11) % 12) + 1}:${hours % 1 ? '30' : '00'}`;
	const axis = (shift: number, label: (hours: number) => string) =>
		Array.from({ length: 13 }, (_, i) => at(5, top(7 + i / 2) + shift, label(7 + i / 2))).flat();
	const want = [
		{ code: 'ECJE 4', name: 'Research Methods', days: [0], start: 420, end: 510, room: 'MAF 205' },
		{ code: 'GEC ART', days: [0], start: 510, end: 720, room: 'SHL 410' },
		{ code: 'FS 11', name: 'Forensic', days: [1], start: 600, end: 810, room: 'MAF 103' }
	];

	it('tells the time from the edges of a block, and always asks', () => {
		const { meetings } = read([...head, ...axis(20, clock), ...texts], tone)!;
		expect(meetings).toMatchObject(want);
		for (const { flags } of meetings)
			expect(flags).toMatchObject([{ kind: 'unclear', field: 'start' }]);
	});

	it('knows labels that stand on the lines', () => {
		expect(read([...head, ...axis(-10, clock), ...texts], tone)!.meetings).toMatchObject(want);
	});

	it('sees a border right above the writing', () => {
		const close = texts.map((word) => ({ ...word, y0: word.y0 - 21, y1: word.y1 - 21 }));
		const { meetings } = read([...head, ...axis(20, clock), ...close], tone)!;
		expect(meetings).toMatchObject(want);
	});

	it('makes no class of a speck or a corner', () => {
		const specks = [
			...at(700, 300, 'i').map((word) => ({ ...word, y1: word.y0 + 3 })),
			...at(700, 500, '—'),
			...at(820, 300, 'fa', 34)
		];
		const { meetings } = read([...head, ...axis(20, clock), ...texts, ...specks], tone)!;
		expect(meetings).toMatchObject(want);
	});

	it('lets rows with a time from and to be as long as they say', () => {
		const label = (y: number, text: string) => at(5, y + 20, text);
		const rows = ['8:00-9:00', '9:00-10:00', '10:00-11:00', '11:00-12:00', '12:00-1:30'];
		const block = (from: number, to: number) =>
			paper((x, y) => (x > 150 && x < 430 && y >= from && y < to ? 200 : 255));
		const words = [
			...head,
			...rows.flatMap((text, i) => label(60 + i * 60, text)),
			...at(180, 260, 'NSTP 1'),
			...at(180, 288, '10706')
		];
		const timeOf = (from: number, to: number) => read(words, block(from, to))!.meetings;
		expect(timeOf(180, 360)).toMatchObject([{ code: 'NSTP 1', start: 600, end: 810 }]);
		expect(timeOf(210, 330)).toMatchObject([{ start: 630, end: 765 }]);
		expect(timeOf(180, 360)[0]!.flags).toMatchObject([{ kind: 'unclear', field: 'start' }]);
	});

	it('leaves the time open when a block has no edges', () => {
		const { meetings } = read([...head, ...axis(20, clock), ...texts], paper())!;
		expect(meetings.every(({ start, noSetTime }) => start === null && !noSetTime)).toBe(true);
	});
});

describe('a week with lines', () => {
	const down = [0, 200, 450, 700, 950];
	/** Rows of 100, from a height of 50 */
	const top = (row: number) => 50 + row * 100;
	const line = (row: number, from = 0, to = 950) => ({ y: top(row), x0: from, x1: to });
	const every = Array.from({ length: 6 }, (_, i) => line(i));
	const head = (...names: string[]) => names.flatMap((name, i) => at(260 + i * 250, 15, name));
	const days = head('Monday', 'Tuesday', 'Friday');
	const side = (...labels: string[]) =>
		labels.flatMap((label, row) => (label ? at(10, top(row) + 40, label) : []));
	const hours = side(
		'8:00 - 9:00',
		'9:00 - 10:00',
		'10:00 - 11:00',
		'11:00 - 12:00',
		'12:00 - 1:00'
	);
	const cell = (day: number, row: number, ...texts: string[]) =>
		texts.flatMap((text, i) => at(210 + day * 250, top(row) + 8 + i * 28, text));
	const page = (strokes: Stroke[] = every) => ({ strokes, down, tone: paper() });
	const times = (words: Word[], strokes?: Stroke[]) =>
		blocksOf(words, page(strokes))!.map(({ day, time, sure }) => [day, time, sure]);

	it('knows from the lines which rows a class takes', () => {
		// On Tuesday there is no line below the second row
		const strokes = [...every.filter(({ y }) => y !== top(2)), line(2, 0, 450), line(2, 700, 950)];
		const blocks = times([...days, ...hours], strokes);
		expect(blocks).toHaveLength(14);
		expect(blocks[0]).toEqual(['Monday', '8:00 AM - 9:00 AM', true]);
		expect(blocks[4]).toEqual(['Monday', '12:00 PM - 1:00 PM', true]);
		expect(blocks[6]).toEqual(['Tuesday', '9:00 AM - 11:00 AM', true]);
	});

	it('finds the times beside the rows that were hard to read or not seen', () => {
		const rules = { ...page(), across: every.map(({ y }) => y) };
		expect(weakTimes([...days, ...hours], rules)).toEqual([]);
		const some = [
			...side('8:00 - 9:00', '00000', '', 'LUNCH', '12:00 - 1:00'),
			...cell(1, 1, 'IT 11')
		];
		const weak = weakTimes([...days, ...some], rules);
		expect(weak.map(({ box }) => box.y0 > top(1) && box.y1 < top(4))).toEqual([true, true, true]);
		expect(weak.every(({ box }) => box.x0 >= 0 && box.x1 <= 200)).toBe(true);
		expect(weak.map(({ words }) => words.map(({ text }) => text))).toEqual([
			['00000'],
			[],
			['LUNCH']
		]);
	});

	it('looks for no times without the days of a week', () => {
		expect(weakTimes(side('8:00', '', '10:00'), { ...page(), across: [50, 150, 250] })).toEqual([]);
	});

	it('tells days apart that stand close together', () => {
		const close = [...at(330, 15, 'Monday'), ...at(405, 15, 'Tuesday'), ...at(490, 15, 'Friday')];
		const narrow = { strokes: every, down: [0, 320, 400, 480, 580], tone: paper() };
		const found = blocksOf([...close, ...hours], narrow)!;
		expect([...new Set(found.map(({ day }) => day))]).toEqual(['Monday', 'Tuesday', 'Friday']);
	});

	it('leaves a list in which a class names its days', () => {
		const row = [...at(0, 400, 'IT 11'), ...at(300, 400, 'Mon Wed Fri'), ...at(600, 400, 'GYM')];
		expect(blocksOf([...row, ...hours], page())).toBeNull();
	});

	it('reads times whose parts stand in cells of their own, with or without a dash', () => {
		const parts = ['8:00', '9:00', '10:00', '11:00', '12:00', '1:00'];
		const words = parts
			.slice(1)
			.flatMap((to, row) => [
				...at(5, top(row) + 40, parts[row]!),
				...(row === 2 ? [] : at(75, top(row) + 40, '-')),
				...at(130, top(row) + 40, to)
			]);
		expect(times([...days, ...words])).toEqual(times([...days, ...hours]));
	});

	it('gives a row without a time the one between its neighbors', () => {
		const lunch = side('8:00 - 9:00', '9:00 - 10:00', '', '11:00 - 12:00', '12:00 - 1:00');
		expect(times([...days, ...lunch])[2]).toEqual(['Monday', '10:00 AM - 11:00 AM', true]);
		const cut = side('8:00 - 9:00', '9:00 - 10:00', '10:00', '11:00 - 12:00', '12:00 - 1:00');
		expect(times([...days, ...cut])).toEqual(times([...days, ...hours]));
		const wrong = side(
			'8:00 - 9:00',
			'9:00 - 10:00',
			'3:00 - 4:00',
			'11:00 - 12:00',
			'12:00 - 1:00'
		);
		expect(times([...days, ...wrong])).toEqual(times([...days, ...hours]));
	});

	it('is not sure when the times do not agree', () => {
		const off = side(
			'8:00 - 9:00',
			'9:00 - 10:30',
			'10:00 - 11:00',
			'11:00 - 12:00',
			'12:00 - 1:00'
		);
		expect(times([...days, ...off]).every(([, , sure]) => !sure)).toBe(true);
		const { meetings } = read([...days, ...off, ...cell(0, 0, 'NSTP 1')], paper(), every, down)!;
		expect(meetings).toMatchObject([{ start: 480, flags: [{ kind: 'unclear', field: 'start' }] }]);
		// A time that is cut off, and is not the one of its neighbors either
		const cut = side('8:00 - 9:00', '9:00 - 10:00', '10:30', '11:00 - 12:00', '12:00 - 1:00');
		expect(times([...days, ...cut]).every(([, , sure]) => !sure)).toBe(true);
	});

	it('is not sure of a first time that was hard to see', () => {
		const words = [...days, ...hours].map((word) =>
			word.text === '8:00' ? { ...word, confidence: 40 } : word
		);
		const blocks = times(words);
		expect(blocks[0]).toEqual(['Monday', '8:00 AM - 9:00 AM', false]);
		expect(blocks[1]).toEqual(['Monday', '9:00 AM - 10:00 AM', true]);
	});

	it('asks for the day of a column whose heading was not read', () => {
		const words = [
			...at(260, 15, 'Monday'),
			...at(760, 15, 'Friday'),
			...at(1010, 15, 'Saturday'),
			...hours,
			...cell(0, 0, 'NSTP 1'),
			...cell(1, 0, 'GEC 108'),
			...cell(2, 0, 'GEC 107')
		];
		const strokes = every.map((stroke) => ({ ...stroke, x1: 1200 }));
		const { meetings } = read(words, paper(), strokes, [...down, 1200])!;
		expect(meetings).toMatchObject([
			{ code: 'NSTP 1', days: [0], flags: [] },
			{ code: 'GEC 108', days: null },
			{ code: 'GEC 107', days: [4], flags: [] }
		]);
	});

	it('leaves a picture without enough times to the others', () => {
		expect(blocksOf([...days, ...side('8:00 - 9:00', '9:00 - 10:00')], page())).toBeNull();
		expect(blocksOf(days, page())).toBeNull();
		expect(blocksOf(hours, page())).toBeNull();
	});

	it('writes a numbered day as it is printed', () => {
		const words = [...head('Day 1', 'Day2', 'Day 3'), ...hours, ...cell(1, 0, 'NSTP 1')];
		const lines = weekFromWords(words, page())!;
		expect(lines[1]!.cells.map(({ text }) => text)).toEqual([
			'NSTP 1',
			'',
			'',
			'Day 2',
			'8:00 AM - 9:00 AM',
			''
		]);
	});

	it('drops teachers wherever they stand, and breaks', () => {
		const words = [
			...days,
			...hours,
			...cell(0, 0, 'Philosophy', 'Ms. Reyes'),
			...cell(0, 1, 'Snacks'),
			...cell(0, 2, 'World Rel/Gen Bio 2', 'Ms. Reyes/', 'Mr. Santos'),
			...cell(0, 3, 'CNF/Gen Bio 2', 'Ms. Reyes/Mr. de la', 'Cruz'),
			...cell(1, 0, 'Trends (HUMSS)', 'Myr. Santos', 'Capstone (STEM)'),
			...cell(1, 1, 'MS Office', 'Sr. Maria, SPC'),
			...cell(1, 2, 'Homeroom', 'J. Santos')
		];
		const { meetings, leftovers } = read(words, paper(), every, down)!;
		expect(leftovers).toEqual([]);
		expect(meetings.map(({ code, name, room }) => [code, name, room])).toEqual([
			['Philosophy', undefined, undefined],
			['World Rel/Gen Bio 2', undefined, undefined],
			['CNF/Gen Bio 2', undefined, undefined],
			['Trends (HUMSS)', 'Trends (HUMSS) Capstone (STEM)', undefined],
			['MS Office', undefined, undefined],
			['Homeroom', undefined, undefined]
		]);
		expect(meetings.every(({ flags }) => !flags.length)).toBe(true);
	});

	it('keeps what stands below the teachers as the room, when most have it', () => {
		const words = [
			...days,
			...hours,
			...cell(0, 0, 'Philosophy', 'Ms. Reyes', 'Malvar B'),
			...cell(1, 0, 'Homeroom', 'Mr. Santos', 'Mabini A')
		];
		expect(read(words, paper(), every, down)!.meetings).toMatchObject([
			{ code: 'Philosophy', room: 'Malvar B' },
			{ code: 'Homeroom', room: 'Mabini A' }
		]);
	});

	it('takes a time in brackets for that of the text above it', () => {
		const strokes = [...every.filter(({ y }) => y !== top(4)), line(4, 0, 200), line(4, 450, 950)];
		const words = [
			...days,
			...hours,
			...cell(0, 3, 'DEAR', '(11:00 - 11:20)', 'CLUBS', '(11:20 - 12:20)', 'Ms. Reyes'),
			...cell(1, 4, 'PE Specialization', '(12:30 - 2:00)'),
			...cell(2, 0, 'Homeroom', '(2:00 - 3:00)'),
			...cell(2, 1, 'NSTP 1', '(9:00 - 9:30)', 'CLUBS')
		];
		const { meetings } = read(words, paper(), strokes, down)!;
		expect(meetings).toMatchObject([
			{ code: 'DEAR', days: [0], start: 660, end: 680, flags: [] },
			{ code: 'CLUBS', days: [0], start: 680, end: 740, flags: [] },
			{ code: 'PE Specialization', days: [1], start: 750, end: 840, flags: [] },
			// Not where it stands
			{ code: 'Homeroom', days: [4], flags: [{ kind: 'unclear', field: 'start' }] },
			// The last one may have had a time of its own
			{ days: [4], start: 540, end: 570, flags: [{ kind: 'unclear', field: 'start' }] }
		]);
	});
});

describe('a part for each day', () => {
	const row = (y: number, time: string) => at(200, y, time);
	/** Each part goes across the page, and the class and room of Tuesday stand beside two times */
	const strokes = [
		...[60, 160, 360].map((y) => ({ y, x0: 0, x1: 950 })),
		{ y: 260, x0: 190, x1: 480 }
	];
	const words = [
		...at(10, 95, 'Monday'),
		...row(100, '7:00 am - 9:00 am'),
		...at(500, 100, 'PPD (LECTURE)'),
		...at(750, 100, 'Room: AOB 305'),
		...at(10, 180, 'Tuesday'),
		...row(200, '10:00 am - 12:00 pm'),
		...at(500, 250, 'PPS (LABORATORY)'),
		...at(750, 200, 'Room: ARI 203'),
		...row(300, '1:00 pm - 2:00 pm'),
		...at(700, 500, 'HAVE A NICE DAY')
	];

	it('gives a class to every time beside it', () => {
		const result = read(words, paper(), strokes)!;
		expect(result.leftovers).toEqual([]);
		expect(result.meetings).toMatchObject([
			{ code: 'PPD', type: 'lec', days: [0], start: 420, end: 540, room: 'AOB 305' },
			{ code: 'PPS', type: 'lab', days: [1], start: 600, end: 720, room: 'ARI 203' },
			{ code: 'PPS', type: 'lab', days: [1], start: 780, end: 840, room: 'ARI 203' }
		]);
	});

	it('is not taken for one without two days beside their times', () => {
		expect(
			read(
				words.filter(({ text }) => text !== 'Tuesday'),
				paper(),
				strokes
			)
		).toBeNull();
	});

	it('leaves a list whose classes are all on another day', () => {
		const list = (code: number, day: number) =>
			['ITS', 'PE 2', 'NSTP'].flatMap((name, i) => [
				...at(code, 100 + i * 60, name),
				...at(day, 100 + i * 60, ['MON', 'TUE', 'SAT'][i]!),
				...row(100 + i * 60, '7:00-9:00 AM'),
				...at(500, 100 + i * 60, 'JPL 207')
			]);
		expect(read(list(10, 110))).toBeNull();
		expect(read(list(110, 10))).toBeNull();
	});
});

describe('weakBlocks', () => {
	const head = [...at(120, 0, 'MONDAY'), ...at(420, 0, 'TUESDAY'), ...at(700, 0, 'WEDNESDAY')];
	const block = (x: number, y: number) => x > 380 && x < 540 && y >= 100 && y < 260;
	const page = {
		tone: paper((x, y) => (block(x, y) ? 180 : 255)),
		strokes: [],
		down: []
	};

	it('gives the whole block around writing that was hard to read, once', () => {
		const words = [
			...head,
			...at(400, 150, 'fa', 30),
			...at(400, 190, 'ML', 40),
			...at(130, 150, 'PE 2')
		];
		const boxes = weakBlocks(words, page);
		expect(boxes).toHaveLength(1);
		expect(boxes[0]!.y0).toBeCloseTo(99, -1);
		expect(boxes[0]!.y1).toBeCloseTo(260, -1);
		expect(boxes[0]!.x0).toBeLessThan(400);
		expect(boxes[0]!.x1).toBeGreaterThan(520);
	});

	it('leaves clear writing, plain paper and pages without days alone', () => {
		expect(weakBlocks([...head, ...at(400, 150, 'PE 2')], page)).toEqual([]);
		expect(weakBlocks([...head, ...at(130, 150, 'fa', 30)], page)).toEqual([]);
		expect(weakBlocks(at(400, 150, 'fa', 30), page)).toEqual([]);
	});
});
