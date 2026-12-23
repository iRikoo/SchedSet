import { describe, expect, it } from 'vitest';
import { parseSchedule } from '../reading/parse.ts';
import {
	isWrapped,
	linesFromWords,
	mergeWords,
	partDigits as partOnPage,
	repair,
	weakCells,
	type Rules,
	type Word
} from './words.ts';

/** Words of one line, from "x@text" pieces. Each letter is 12 wide, and the writing 24 high. */
const line = (y: number, text: string, confidence = 95): Word[] => {
	let x = 0;
	return text.split(/\s+/).map((piece) => {
		const [, place, word] = /^(?:(\d+)@)?(.+)$/s.exec(piece)!;
		x = place ? Number(place) : x + 10;
		const found = { text: word!, confidence, x0: x, y0: y, x1: x + word!.length * 12, y1: y + 24 };
		x = found.x1;
		return found;
	});
};
const cells = (words: Word[], across?: number[], down?: number[]) =>
	linesFromWords(words, { across, down }).map((row) => row.cells.map(({ text }) => text));

describe('repair', () => {
	it.each([
		['HCl', 'HCI'],
		['1T', 'IT'],
		['1T302', 'IT302'],
		['R2O4', 'R204'],
		['1.00PM', '1:00PM'],
		['1;00', '1:00'],
		['|GYM|', 'GYM'],
		['Capital', 'Capital'],
		['lab', 'lab'],
		['3.0', '3.0'],
		['ImT11', 'IT11'],
		['Im12', 'IT12'],
		['11***', '11'],
		['11%', '11'],
		['3C™', '3C'],
		['(GYM)', '(GYM)']
	])('turns %s into %s', (from, to) => {
		expect(repair(from)).toBe(to);
	});
});

describe('linesFromWords', () => {
	it('joins the words of a line, whatever their order', () => {
		const words = [...line(100, 'Tuesday'), ...line(40, 'HCI - 9:30am to 11:30am').reverse()];
		expect(cells(words)).toEqual([['HCI - 9:30am to 11:30am'], ['Tuesday']]);
	});

	it('is not misled by digits that hang below their line', () => {
		const below = [200, 500, 800, 1100].flatMap((x, i) => {
			const [letters, digit] = line(100 + i * 50, `${x}@IS ${x + 34}@5`);
			return [letters!, { ...digit!, y0: digit!.y0 + 7, y1: digit!.y1 + 7 }];
		});
		const words = [...line(0, '200@MON 500@TUE 800@WED 1100@THU'), ...below];
		expect(cells(words)[0]).toEqual(['MON', 'TUE', 'WED', 'THU']);
	});

	it('follows lines that lean', () => {
		const lean = (words: Word[]) =>
			words.map((w) => ({ ...w, y0: w.y0 + w.x0 * 0.06, y1: w.y1 + w.x0 * 0.06 }));
		const words = [
			...lean(line(40, 'IT 301 300@Networking 700@TTh')),
			...lean(line(90, 'IT 302 300@Databases 700@MWF'))
		];
		expect(cells(words)).toEqual([
			['IT 301', 'Networking', 'TTh'],
			['IT 302', 'Databases', 'MWF']
		]);
	});

	it('tells headings apart that stand close together', () => {
		const words = [
			...line(40, 'Subject 90@Code 170@Units 260@Days 500@Time'),
			...line(90, 'IT 301 170@3.0 260@TTh 500@1:00 PM - 2:30 PM')
		];
		expect(cells(words)).toEqual([
			['Subject Code', 'Units', 'Days', 'Time'],
			['IT 301', '3.0', 'TTh', '1:00 PM - 2:30 PM']
		]);
	});

	it('uses the lines of a table for its columns when none was missed', () => {
		const words = [
			...line(20, 'Code 100@Days 200@Time 500@Room'),
			...line(80, 'IT 1 100@MWF 200@8:00 AM - 9:00 AM 420@COMLAB 3'),
			...line(140, 'IT 2 200@8:00 AM - 9:00 AM 500@R2')
		];
		expect(cells(words, [5, 60, 120, 180], [0, 95, 190, 415, 600]).slice(1)).toEqual([
			['IT 1', 'MWF', '8:00 AM - 9:00 AM', 'COMLAB 3'],
			['IT 2', '', '8:00 AM - 9:00 AM', 'R2']
		]);
	});

	it('puts words under their heading, and keeps an empty cell empty', () => {
		const words = [
			...line(40, 'Subject Code 300@Days 500@Time 900@Room'),
			...line(90, 'IT 301 300@TTh 500@1:00 PM - 2:30 PM 900@R204'),
			...line(140, 'RIZAL 500@9:00 AM - 10:30 AM 900@GYM')
		];
		expect(cells(words).slice(1)).toEqual([
			['IT 301', 'TTh', '1:00 PM - 2:30 PM', 'R204'],
			['RIZAL', '', '9:00 AM - 10:30 AM', 'GYM']
		]);
	});

	it('gives back the colon that a blurry photo loses', () => {
		expect(cells(line(40, 'IT 301 1 00 PM - 2 30 PM'))).toEqual([['IT 301 1:00 PM - 2:30 PM']]);
	});

	it('reads a cell with several lines as one, between the lines of a table', () => {
		const words = [
			...line(20, 'Code 200@Title 500@Days 700@Time'),
			...line(80, '200@Advanced 700@8:00 AM -'),
			...line(95, 'IT 302 500@MWF'),
			...line(112, '200@Databases 700@9:00 AM'),
			...line(180, '700@1:00 PM -'),
			...line(195, 'PE 4 200@Sports 500@Sat'),
			...line(212, '700@4:00 PM')
		];
		const across = [5, 60, 160, 260];
		expect(isWrapped(words, across)).toBe(true);
		expect(cells(words, across).slice(1)).toEqual([
			['IT 302', 'Advanced Databases', 'MWF', '8:00 AM - 9:00 AM'],
			['PE 4', 'Sports', 'Sat', '1:00 PM - 4:00 PM']
		]);
	});

	it('does not join two rows when a line between them was missed', () => {
		const words = [
			...line(20, 'Code 200@Days 500@Time 900@Room'),
			...line(80, 'IT 1 200@MWF 500@8:00 AM - 9:00 AM 900@R1'),
			...line(140, 'IT 2 200@TTh 500@8:00 AM - 9:00 AM 900@R2')
		];
		expect(cells(words, [5, 60, 180])).toHaveLength(3);
	});

	describe('with a cell that reaches over two rows', () => {
		const rules = {
			across: [5, 60, 110, 160, 210],
			down: [0, 195, 495, 695],
			// The line at 110 stops short of the codes
			spans: [
				[0, 900],
				[0, 900],
				[195, 900],
				[0, 900],
				[0, 900]
			].map((span) => [span as [number, number]])
		};
		const table = (codes: Word[]) => [
			...line(20, 'Code 200@Time 500@Days 700@Room'),
			...codes,
			...line(72, '200@7:00 AM - 9:00 AM 500@MON 700@JPL 207'),
			...line(122, '200@7:00 AM - 10:00 AM 500@WED 700@LAB 3'),
			...line(172, 'PE 4 200@1:00 PM - 3:00 PM 500@TUE 700@GYM')
		];
		const codesOf = (words: Word[], given = rules) =>
			linesFromWords(words, given).map((row) => row.cells[0]!.text);

		it('gives the code to both', () => {
			expect(codesOf(table(line(95, 'Comp 5')))).toEqual(['Code', 'Comp 5', 'Comp 5', 'PE 4']);
			expect(codesOf(table(line(72, 'Comp 5')))).toEqual(['Code', 'Comp 5', 'Comp 5', 'PE 4']);
		});

		it('keeps it whole when it stands right on the line between them', () => {
			const [comp, five] = line(97, 'Comp 5');
			const codes = [comp!, { ...five!, y0: 100, y1: 124 }];
			expect(codesOf(table(codes))).toEqual(['Code', 'Comp 5', 'Comp 5', 'PE 4']);
		});

		it('leaves two codes alone, and an empty cell that has its own lines', () => {
			const two = table([...line(72, 'IT 1'), ...line(122, 'IT 2')]);
			expect(codesOf(two)).toEqual(['Code', 'IT 1', 'IT 2', 'PE 4']);
			const lined = { ...rules, spans: rules.across.map(() => [[0, 900] as [number, number]]) };
			expect(codesOf(table(line(72, 'IT 1')), lined)).toEqual(['Code', 'IT 1', '', 'PE 4']);
		});
	});

	it('parts a title from the headings below it in one frame', () => {
		const words = [
			...line(20, '260@REGULAR CLASSES'),
			...line(65, '200@Date: 24 - 12 - 2026 (Thursday)'),
			...line(115, 'S.N 100@Batches 400@Time 700@Subjects'),
			...line(180, '01 100@BBA 400@2:30PM-3:30PM 700@Statistics')
		];
		expect(cells(words, [5, 160, 220, 280], [0, 90, 390, 690, 900])).toEqual([
			['REGULAR CLASSES'],
			['Date: 24 - 12 - 2026 (Thursday)'],
			['S.N', 'Batches', 'Time', 'Subjects'],
			['01', 'BBA', '2:30PM-3:30PM', 'Statistics']
		]);
	});

	describe('with writing around the table', () => {
		const down = [0, 95, 295, 495, 700];
		const head = line(20, 'Code 100@Days 300@Time 500@Room');
		const row = (y: number, code: string, day: string) =>
			line(y, `${code} 100@${day} 300@8:00-9:00 500@R1`);
		const read = (code: string, day: string) => [code, day, '8:00-9:00', 'R1'];

		it('keeps a title far above a row out of it, with a speck between them', () => {
			const words = [
				...line(20, '60@Class Schedule for: SY 2025, 2nd Semester'),
				...line(80, '400@E'),
				...row(150, 'IT 1', 'MWF'),
				...row(210, 'IT 2', 'TTh'),
				...row(270, 'IT 3', 'Sat')
			];
			expect(cells(words, [5, 190, 250, 310], down)).toEqual([
				['Class Schedule for: SY 2025, 2nd Semester'],
				['E'],
				read('IT 1', 'MWF'),
				read('IT 2', 'TTh'),
				read('IT 3', 'Sat')
			]);
		});

		it('keeps the foot of the page out of the last row', () => {
			const words = [
				...head,
				...row(80, 'IT 1', 'MWF'),
				...row(140, 'IT 2', 'TTh'),
				...line(400, 'Location: Hakim Plaza, College Road, third floor')
			];
			expect(cells(words, [5, 60, 120, 440], down).slice(1)).toEqual([
				read('IT 1', 'MWF'),
				read('IT 2', 'TTh'),
				['Location: Hakim Plaza, College Road, third floor']
			]);
		});

		it('ends the table below an empty band', () => {
			const words = [...head, ...row(80, 'IT 1', 'MWF'), ...line(260, '110@T 510@D')];
			expect(cells(words, [5, 60, 120, 240, 300], down).slice(1)).toEqual([
				read('IT 1', 'MWF'),
				['T', 'D']
			]);
		});
	});

	it('gives a wrapped name to the nearest row when a line is missing', () => {
		const words = [
			...line(20, 'Code 200@Title 500@Days 700@Time'),
			...line(80, 'IT 1 200@Advanced 500@MWF 700@8:00-9:00'),
			...line(108, '200@Databases'),
			...line(160, 'IT 2 200@Human 500@TTh 700@9:00-10:00'),
			...line(188, '200@Interaction')
		];
		expect(cells(words, [5, 60, 230], [0, 195, 495, 695, 900]).slice(1)).toEqual([
			['IT 1', 'Advanced Databases', 'MWF', '8:00-9:00'],
			['IT 2', 'Human Interaction', 'TTh', '9:00-10:00']
		]);
	});

	it('parts two rows that both have a time, also when only one begins at the left', () => {
		const words = [
			...line(20, 'Code 200@Days 400@Time 700@Room'),
			...line(80, 'IT 1 200@MWF 400@8:00-9:00 700@R1'),
			...line(130, '200@TTh 400@9:00-10:00 700@R2'),
			...line(200, 'IT 2 200@Sat 400@1:00-2:00 700@R3')
		];
		expect(cells(words, [5, 60, 180, 240], [0, 195, 395, 695, 900]).slice(1)).toEqual([
			['IT 1', 'MWF', '8:00-9:00', 'R1'],
			['', 'TTh', '9:00-10:00', 'R2'],
			['IT 2', 'Sat', '1:00-2:00', 'R3']
		]);
	});

	it('joins wrapped names in a table without lines', () => {
		const words = [
			...line(20, 'Period 200@No. of minutes 420@Course code 620@Subjects 1100@Teachers'),
			...line(80, '7:20-8:20 200@(60) 420@CORE 620@215 CENTURY LITERATURE FROM 1100@L. SANTOS'),
			...line(115, '620@THE PHILIPPINES'),
			...line(180, '8:20-9:20 200@(60) 420@CORE 620@ORAL COMMUNICATION 1100@J. VIDAL')
		];
		expect(cells(words).slice(1)).toEqual([
			['7:20-8:20', '(60)', 'CORE', '21ST CENTURY LITERATURE FROM THE PHILIPPINES', 'L. SANTOS'],
			['8:20-9:20', '(60)', 'CORE', 'ORAL COMMUNICATION', 'J. VIDAL']
		]);
	});

	it.each(['21S', '215', '2151', '21ST'])('reads %s CENTURY as 21ST', (text) => {
		expect(cells(line(40, `${text} CENTURY LITERATURE`))).toEqual([['21ST CENTURY LITERATURE']]);
	});

	it('gives a room that stands beside two rows to both', () => {
		const words = [
			...line(20, 'Code 200@Time 500@Days 700@Room'),
			...line(72, 'IT 1 200@7:00-9:00 500@MON'),
			...line(95, '700@03'),
			...line(122, 'IT 2 200@7:00-10:00 500@WED'),
			...line(172, 'PE 4 200@1:00-3:00 500@TUE 700@GYM')
		];
		const across = [5, 60, 110, 160, 210];
		const spans = across.map((y) => [[0, y === 110 ? 695 : 900] as [number, number]]);
		const lines = linesFromWords(words, { across, down: [0, 195, 495, 695, 900], spans });
		expect(lines.map((row) => row.cells[3]!.text)).toEqual(['Room', '03', '03', 'GYM']);
	});

	it.each([
		['1lam-12pm', '11am-12pm'],
		['1Tam-02pm', '11am-02pm'],
		['I Fam-02pin', '11am-02pm'],
		['11lam-12pm', '11am-12pm'],
		['10am-11am', '10am-11am'],
		['1 pm-2 pm', '1 pm-2 pm']
	])('reads the time %s as %s', (from, to) => {
		const words = [
			...line(20, 'Code 200@Time 600@Days'),
			...line(80, `IT 1 200@${from} 600@TUE`),
			...line(140, 'IT 2 200@7:00-8:30 600@TUE')
		];
		expect(cells(words)[1]![1]).toBe(to);
	});

	it('puts the colon back in a column of times', () => {
		const words = [
			...line(20, 'Code 200@Time 600@Days'),
			...line(80, 'PE 4 200@01.00 - 03 00 600@TUE'),
			...line(140, 'IT 5 200@7:00 08:30 600@TUE')
		];
		expect(cells(words).map(([, time]) => time)).toEqual(['Time', '01:00 - 03:00', '7:00 08:30']);
	});

	it('trims a box that lies over the next words', () => {
		const words = [
			...line(40, 'Subject 100@Code 300@Days 500@Time'),
			...line(90, 'IT 301 300@TTh 500@1:00 PM - 2:30 PM')
		];
		words[0]!.x1 = 400;
		expect(cells(words)).toEqual([
			['Subject Code', 'Days', 'Time'],
			['IT 301', 'TTh', '1:00 PM - 2:30 PM']
		]);
	});

	it('gives nothing for no words or only specks', () => {
		expect(linesFromWords([])).toEqual([]);
		expect(linesFromWords(line(40, '| ~ .'))).toEqual([]);
	});
});

describe('weakCells', () => {
	const table = (row: Word[]) => [
		...line(20, 'Code 200@Days 400@Time 700@Room'),
		...line(80, 'IT 1 200@MWF 400@8:00-9:00 700@R1'),
		...row,
		...line(200, 'IT 3 200@Sat 400@1:00-2:00 700@R3')
	];
	const lined: Rules = { across: [5, 60, 120, 180, 240], down: [0, 195, 395, 695, 900] };
	const weak = (words: Word[], rules: Rules) =>
		weakCells(words, rules).map(({ holds, words, box }) => ({
			holds,
			text: words.map(({ text }) => text).join(' '),
			box
		}));

	it.each([
		['with lines', lined],
		['without lines', {}]
	])('offers a code that was hard to read, %s', (_, rules) => {
		const [it, two, ...rest] = line(140, 'IT 2 200@TTh 400@9:00-10:00 700@R2');
		const found = weak(table([it!, { ...two!, confidence: 30 }, ...rest]), rules);
		expect(found).toMatchObject([{ holds: 'code', text: 'IT 2' }]);
		expect(found[0]!.box.y0).toBeLessThan(140);
		expect(found[0]!.box.y1).toBeGreaterThan(164);
	});

	it.each([
		['with lines', lined],
		['without lines', {}]
	])('offers a day that was not seen, %s', (_, rules) => {
		const [cell, ...more] = weak(table(line(140, 'IT 2 400@9:00-10:00 700@R2')), rules);
		expect(more).toEqual([]);
		expect(cell).toMatchObject({ holds: 'days', text: '' });
		// Around the writing of its own row, and clear of the rows above and below
		const { x0, y0, x1, y1 } = cell!.box;
		expect(x0).toBeLessThan(230);
		expect(x1).toBeGreaterThan(260);
		expect([y0 > 104, y0 < 138, y1 > 166, y1 < 200]).toEqual([true, true, true, true]);
	});

	it('offers a day beside a start and an end', () => {
		const words = [
			...line(20, 'Code 200@Start 400@End 600@Day'),
			...line(80, 'IT 1 200@07:00a 400@09:00a 600@M'),
			...line(140, 'IT 2 200@07:00a 400@10:00a')
		];
		expect(weak(words, {})).toMatchObject([{ holds: 'days', text: '' }]);
	});

	it('offers the line with the code, when a name goes on below it', () => {
		const words = [
			...line(20, 'Subject 300@Days 500@Time'),
			...line(80, 'IT 1+ -', 30),
			...line(95, '300@MWF 500@8:00-9:00'),
			...line(110, 'Networking'),
			...line(180, 'PE 4 300@TTh 500@8:00-9:00')
		];
		const rules = { across: [5, 60, 160, 240], down: [0, 290, 490, 700] };
		expect(weak(words, rules)).toMatchObject([{ holds: 'code', text: 'IT 1+ -' }]);
	});

	it('leaves the writing around the table alone', () => {
		const words = [
			...line(20, 'Code 200@Days 400@Time 700@Room'),
			...line(80, 'IT 1 200@MWF 400@8:00-9:00 700@R1'),
			...line(300, 'Printed by the office of the registrar', 30)
		];
		expect(weak(words, { ...lined, across: [5, 60, 120, 340] })).toEqual([]);
	});
});

it('adds only words that stand where nothing was found', () => {
	const first = line(40, 'IT 301');
	const second = [...line(40, 'lT 3O1'), ...line(40, '300@F')];
	expect(mergeWords(first, second).map(({ text }) => text)).toEqual(['IT', '301', 'F']);
});

describe('classes from a photo', () => {
	const read = (words: Word[]) => parseSchedule(linesFromWords(words)).meetings;

	it('asks about words that were hard to see', () => {
		const words = [...line(40, 'Monday'), ...line(90, 'HCI - 9:30am to 11:30am (GYM)')];
		expect(read(words)).toMatchObject([{ code: 'HCI', days: [0], flags: [] }]);
		words[3]!.confidence = 40;
		expect(read(words)).toMatchObject([
			{ code: 'HCI', start: 570, flags: [{ kind: 'unclear', field: 'start', raw: '9:30am' }] }
		]);
	});

	it('does not ask about a teacher or a name', () => {
		const words = line(40, 'IT 301 Networking TTh 1:00 PM - 2:30 PM R204 Santos');
		words[2]!.confidence = words.at(-1)!.confidence = 30;
		expect(read(words)).toMatchObject([{ code: 'IT 301', flags: [] }]);
	});

	it('tells the columns of a ruled table whose headings are not in the picture', () => {
		const words = [
			...line(20, '512054 200@BSIT 400@COMP 6 700@Applications 1000@07:00a 1200@09:00a 1400@S'),
			...line(80, '512055 200@BSIT 400@IT 16 700@Structures 1000@10:30a 1200@12:00p 1400@TTH'),
			...line(140, '512056 200@BSIT 400@IT 17 700@Troubleshooting 1000@07:00a 1200@09:00a 1400@F')
		];
		const down = [0, 195, 395, 695, 995, 1195, 1395, 1600];
		const lines = linesFromWords(words, { across: [5, 60, 120, 180], down });
		expect(parseSchedule(lines).meetings).toMatchObject([
			{ code: 'COMP 6', days: [5], start: 420, end: 540 },
			{ code: 'IT 16', days: [1, 3], start: 630, end: 720 },
			{ code: 'IT 17', days: [4], start: 420, end: 540 }
		]);
		const missing = words.filter(({ text }) => text !== 'TTH');
		expect(weakCells(missing, { across: [5, 60, 120, 180], down })).toMatchObject([
			{ holds: 'days', words: [] }
		]);
	});

	it('takes the first cell for the code when the headings could not be read, and asks', () => {
		const words = line(40, 'RIZAL 200@TTh 400@9:00 AM - 10:30 AM 800@GYM');
		expect(read(words)).toMatchObject([
			{ code: 'RIZAL', days: [1, 3], start: 540, flags: [{ kind: 'unclear', field: 'code' }] }
		]);
	});
});

describe('partDigits', () => {
	/**
	 * Letters are drawn as solid bars, 14 wide and 20 tall, with this much paper after each. Below
	 * them is another word, whose letters stand 3 apart, or `usual`.
	 */
	const drawOn = (usual: number, ...gaps: number[]) => {
		const picture = { width: 300, height: 80, data: new Uint8ClampedArray(24_000).fill(255) };
		const line = (top: number, between: number[]) => {
			let x = 10;
			for (const gap of [...between, 0]) {
				for (let y = top; y < top + 20; y++) picture.data.fill(0, y * 300 + x, y * 300 + x + 14);
				x += 14 + gap;
			}
		};
		line(10, gaps);
		line(
			50,
			Array.from({ length: 10 }, () => usual)
		);
		return picture;
	};
	const draw = (...gaps: number[]) => drawOn(3, ...gaps);
	const partDigits = (picture: ReturnType<typeof draw>, words: Word[]) =>
		partOnPage(picture, words, [...words, { ...word('DEPARTMENTO', 10, 290), y0: 50, y1: 70 }]);
	const word = (text: string, x0: number, x1: number, confidence = 60): Word => ({
		text,
		confidence,
		x0,
		x1,
		y0: 10,
		y1: 30
	});
	const read = (words: Word[]) => words.map(({ text, confidence }) => [text, confidence]);

	it('parts a number from its letters where there is a space', () => {
		const words = partDigits(draw(3, 10), [word('ITS', 9, 66, 91)]);
		expect(words).toEqual([word('IT', 10, 41, 91), word('5', 51, 65, 91)]);
	});

	it('is sure of a number with a clear space, though the word was not', () => {
		expect(read(partDigits(draw(3, 10), [word('PES', 10, 65)]))).toEqual([
			['PE', 80],
			['5', 80]
		]);
	});

	it.each([
		['5S', 'IT', '5', draw(3, 10)],
		['s', 'IT', '5', draw(3, 10)],
		['SS', 'A', '55', draw(10, 3)],
		['55S', 'A', '55', draw(10, 3)]
	])('takes a glyph read twice for one: %s', (tail, letters, digits, picture) => {
		const words = partDigits(picture, [word(letters + tail, 10, 65)]);
		expect(words.map(({ text }) => text)).toEqual([letters, digits]);
	});

	it.each([
		['CSS', 'CS', draw(3, 10)],
		['CS5S', 'CS', draw(3, 10)],
		['SSS', 'SS', draw(3, 10)]
	])('looks for the space on either side of an S: %s', (text, letters, picture) => {
		const words = partDigits(picture, [word(text, 10, 65)]);
		expect(words.map((one) => one.text)).toEqual([letters, '5']);
	});

	it('mends a number that was already parted from its letters', () => {
		const words = [word('IT', 10, 41), word('5S', 51, 65)];
		expect(read(partDigits(draw(3, 10), words))).toEqual([
			['IT', 80],
			['5', 80]
		]);
	});

	it('mends it across the wide space of a typewriter font', () => {
		const words = [word('IT', 10, 41), word('5S', 70, 84)];
		expect(read(partDigits(draw(3, 29), words))).toEqual([
			['IT', 80],
			['5', 80]
		]);
	});

	it('still asks about an S that stands alone', () => {
		const words = [word('RM', 10, 41), word('S', 51, 65, 55)];
		expect(read(partDigits(draw(3, 10), words))).toEqual([
			['RM', 60],
			['5', 55]
		]);
		const sure = [word('CRUZ', 10, 75, 95), word('S', 85, 99, 95)];
		expect(partDigits(draw(3, 3, 3, 10), sure)).toEqual(sure);
	});

	it.each([
		['even gaps', 'ITS', draw(3, 3)],
		['a gap not much wider than the others', 'ITS', draw(6, 8)],
		['a narrow gap in a short word', 'AS', draw(4)],
		['letters that touch', 'ITS', draw(0, 10)],
		['more glyphs after the space than digits', 'IT5S', draw(3, 10, 3)],
		['days', 'MWS', draw(3, 10)],
		['days', 'TTHS', draw(3, 3, 10)],
		['a name', 'Its', draw(3, 10)],
		['no ink', 'ITS', draw()],
		['a small s for many', 'CDs', draw(3, 3)],
		['letters set as wide as all others', 'ES', drawOn(8, 8)],
		['a 5 of its own after the S', 'ITS5', draw(3, 10)]
	])('leaves a word with %s as it was', (_, text, picture) => {
		const words = [word(text, 10, 90)];
		expect(partDigits(picture, words)).toEqual(words);
	});

	it('leaves letters that have their number already', () => {
		const words = [word('IS', 10, 34), word('1', 44, 58)];
		expect(partDigits(draw(10, 10), words)).toEqual(words);
	});

	it('leaves a word alone when little else shows how far letters stand apart', () => {
		const words = [word('ITS', 10, 66)];
		expect(partOnPage(draw(3, 10), words)).toEqual(words);
	});

	it('leaves a list of days as it was', () => {
		const words = [word('M', 10, 24), word('W', 27, 41), word('S', 51, 65)];
		expect(partDigits(draw(3, 10), words)).toEqual(words);
	});
});
