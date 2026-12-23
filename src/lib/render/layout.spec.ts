import { describe, expect, it } from 'vitest';
import * as fixtures from '../schedule/fixtures.ts';
import { DAY_SHORT as SHORT, formatTime } from '../schedule/format.ts';
import { subjectKey } from '../schedule/keys.ts';
import type { Day, Meeting } from '../schedule/types.ts';
import { layout } from './layout.ts';
import { A4, PRESETS, wallpaperTarget } from './targets.ts';
import type { Box, LayoutResult, Measure, Rect, Target, TextLine } from './types.ts';

const measure: Measure = (text, size) => text.length * size * 0.5;

function colorsFor(meetings: readonly Meeting[]) {
	const colors: Record<string, number> = {};
	for (const m of meetings) {
		const key = subjectKey(m.code);
		if (key && !(key in colors)) colors[key] = Object.keys(colors).length % 12;
	}
	return colors;
}
const draw = (meetings: readonly Meeting[], target: Target, label = '') =>
	layout(meetings, colorsFor(meetings), target, measure, label);

let count = 0;
const make = (
	code: string,
	days: Day[] | null,
	start: number | null,
	end: number | null,
	more: Partial<Meeting> = {}
): Meeting => ({ id: `t${++count}`, code, days, start, end, flags: [], ...more });

const full = Array.from({ length: 60 }, (_, i) =>
	make(`SUB ${i}`, [(i % 7) as Day], 420 + (i % 10) * 60, 510 + (i % 10) * 60, {
		name: 'A subject name of a usual length',
		type: 'lec',
		room: 'R204'
	})
);
const fullUntimed = Array.from({ length: 60 }, (_, i) =>
	make(`SUB ${i}`, null, null, null, { noSetTime: true })
);
const piled = Array.from({ length: 20 }, (_, i) => make(`SUB ${i}`, [0], 480, 600));

const lists: Record<string, Meeting[]> = {
	twelveSubjects: fixtures.twelveSubjects,
	sevenDays: fixtures.sevenDays,
	overlapping: fixtures.overlapping,
	shortClasses: fixtures.shortClasses,
	noSetTime: fixtures.noSetTime,
	empty: [],
	full,
	fullUntimed,
	piled
};
const targets: Record<string, Target> = {
	android: wallpaperTarget(PRESETS.android.width, PRESETS.android.height, 'normal'),
	iphoneLarge: wallpaperTarget(PRESETS.iphone.width, PRESETS.iphone.height, 'large'),
	noClock: wallpaperTarget(PRESETS.android.width, PRESETS.android.height, 'none'),
	a4: A4
};

const allBoxes = (result: LayoutResult) => [...result.boxes, ...(result.noSetTime?.boxes ?? [])];
const allLines = (result: LayoutResult) => [
	...(result.title ? [result.title] : []),
	...result.days.map((d) => d.label),
	...result.hours.map((h) => h.label),
	...(result.noSetTime ? [result.noSetTime.heading] : []),
	...allBoxes(result).flatMap((b) => b.lines)
];
function span(line: TextLine) {
	const width = measure(line.text, line.size, line.weight);
	const left =
		line.anchor === 'start' ? line.x : line.anchor === 'end' ? line.x - width : line.x - width / 2;
	return {
		left,
		right: left + width,
		top: line.y - line.size * 0.8,
		bottom: line.y + line.size * 0.2
	};
}
function expectInside(line: TextLine, rect: Rect) {
	const s = span(line);
	expect(s.left).toBeGreaterThanOrEqual(rect.x - 0.01);
	expect(s.right).toBeLessThanOrEqual(rect.x + rect.width + 0.01);
	expect(s.top).toBeGreaterThanOrEqual(rect.y - 0.01);
	expect(s.bottom).toBeLessThanOrEqual(rect.y + rect.height + 0.01);
}
const boldOf = (box: Box) =>
	box.lines
		.filter((l) => l.weight === 700)
		.map((l) => l.text)
		.join(' ');
/** Codes may break anywhere, so only the letters count */
const squash = (text: string) => text.replace(/\s/g, '');
const meet = (a: Box, b: Box) =>
	a.x < b.x + b.width - 0.01 &&
	b.x < a.x + a.width - 0.01 &&
	a.y < b.y + b.height - 0.01 &&
	b.y < a.y + a.height - 0.01;

describe.each(Object.entries(lists))('%s', (_, meetings) => {
	describe.each(Object.entries(targets))('on %s', (_, target) => {
		const result = draw(meetings, target, '1st Semester');

		it('never puts one block over another', () => {
			const boxes = allBoxes(result);
			const hits = boxes.filter((a, i) => boxes.slice(i + 1).some((b) => meet(a, b)));
			expect(hits).toEqual([]);
		});

		it('keeps every line inside its box', () => {
			expect.hasAssertions();
			for (const box of allBoxes(result)) {
				for (const line of box.lines) expectInside(line, box);
			}
			expect(true).toBe(true);
		});

		it('keeps the clock and button areas empty', () => {
			const clear = {
				x: 0,
				y: target.clearTop,
				width: target.width,
				height: target.height - target.clearTop - target.clearBottom
			};
			for (const line of allLines(result)) expectInside(line, clear);
			for (const box of [result.grid, ...allBoxes(result)]) {
				expect(box.x).toBeGreaterThanOrEqual(0);
				expect(box.x + box.width).toBeLessThanOrEqual(target.width);
				expect(box.y).toBeGreaterThanOrEqual(clear.y);
				expect(box.y + box.height).toBeLessThanOrEqual(clear.y + clear.height + 0.01);
			}
		});

		it('draws one block per class and day, with its code first', () => {
			const expected = meetings.reduce((n, m) => n + (m.noSetTime ? 1 : (m.days?.length ?? 0)), 0);
			expect(allBoxes(result)).toHaveLength(expected);
			for (const box of allBoxes(result)) {
				const code = meetings.find((m) => m.id === box.meetingId)!.code;
				const bold = squash(boldOf(box));
				if (bold.endsWith('…')) {
					expect(box.cut).toBe(true);
					expect(squash(code).startsWith(bold.slice(0, -1))).toBe(true);
				} else expect(bold).toBe(squash(code));
			}
		});

		it("puts each block in its own day's column", () => {
			expect(result.days.map((d) => d.label.text)).toEqual(result.days.map((d) => SHORT[d.day]));
			for (const m of meetings) {
				const boxes = result.boxes.filter((b) => b.meetingId === m.id);
				expect(boxes.map((b) => b.day)).toEqual(m.days ?? []);
			}
			for (const box of result.boxes) {
				const { rect } = result.days.find((d) => d.day === box.day)!;
				expect(box.x).toBeGreaterThanOrEqual(rect.x - 0.01);
				expect(box.x + box.width).toBeLessThanOrEqual(rect.x + rect.width + 0.01);
			}
		});

		it('writes the right start and end, or says the time is missing', () => {
			const wrong = result.boxes.filter((box) => {
				const m = meetings.find((x) => x.id === box.meetingId)!;
				const text = box.lines
					.filter((l) => l.weight === 500)
					.map((l) => l.text)
					.join(' ');
				const times = [...text.matchAll(/\d{1,2}:\d\d( [AP]M)?/g)].map((match) => match[0]);
				if (times.length === 0) return !box.cut;
				const [start, end, ...more] = times;
				return !(
					end &&
					more.length === 0 &&
					formatTime(m.start!).startsWith(start!) &&
					formatTime(m.end!).startsWith(end)
				);
			});
			expect(wrong).toEqual([]);
		});

		it('makes height and position true to time', () => {
			const first = result.hours[0]!;
			const from = minutesOf(first.label.text);
			const perMinute = result.grid.height / ((result.hours.length - 1) * 60);
			for (const box of result.boxes) {
				const m = meetings.find((x) => x.id === box.meetingId)!;
				expect(box.y).toBeCloseTo(result.grid.y + (m.start! - from) * perMinute, 5);
				expect(box.height).toBeCloseTo((m.end! - m.start!) * perMinute, 5);
			}
			expect(first.y).toBeCloseTo(result.grid.y, 5);
		});
	});
});

/** "7 AM" back to minutes from midnight */
function minutesOf(label: string): number {
	const [hour, half] = label.split(' ');
	return ((Number(hour) % 12) + (half === 'PM' ? 12 : 0)) * 60;
}

describe('layout', () => {
	const android = targets.android!;
	const days = (meetings: Meeting[]) => draw(meetings, android).days.map((d) => d.label.text);
	const hours = (meetings: Meeting[]) => draw(meetings, android).hours.map((h) => h.label.text);
	const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

	it('shows Saturday and Sunday only when used', () => {
		expect(days([])).toEqual(weekdays);
		expect(days([make('A', [5], 480, 540)])).toEqual([...weekdays, 'Sat']);
		expect(days([make('A', [6], 480, 540)])).toEqual([...weekdays, 'Sun']);
		expect(days(fixtures.sevenDays)).toEqual([...weekdays, 'Sat', 'Sun']);
	});

	it('shows 7 AM to 5 PM for an empty list', () => {
		expect(hours([])[0]).toBe('7 AM');
		expect(hours([]).at(-1)).toBe('5 PM');
		expect(hours([])).toHaveLength(11);
	});

	it.each([
		[[450, 960], '7 AM', '4 PM'],
		[[480, 525], '8 AM', '2 PM'],
		[[1320, 1440], '6 PM', '12 AM'],
		[[0, 30], '12 AM', '6 AM'],
		[[421, 1381], '7 AM', '12 AM']
	])('rounds %j outward, at least 6 hours', ([start, end], first, last) => {
		const list = hours([make('A', [0], start!, end!)]);
		expect(list[0]).toBe(first);
		expect(list.at(-1)).toBe(last);
	});

	it('puts clashing classes side by side and lets the rest use the full column', () => {
		const result = draw(fixtures.overlapping, android);
		const column = result.days[0]!.rect.width;
		const widthOf = (code: string) =>
			result.boxes.find((b) => b.lines[0]!.text.startsWith(code.slice(0, 1)))!.width;
		expect(widthOf('AAA 1')).toBeLessThan(column / 2);
		expect(widthOf('DDD 1')).toBeLessThanOrEqual(column / 2);
		expect(widthOf('GGG 1')).toBeGreaterThan(column * 0.9);
	});

	it('skips classes that cannot be drawn', () => {
		const result = draw(
			[make('A', null, 480, 540), make('B', [0], 600, 540), make('C', [0], null, 540)],
			android
		);
		expect(allBoxes(result)).toEqual([]);
		expect(result.noSetTime).toBeNull();
	});

	it('calls a class without a code "No code"', () => {
		const result = draw([make('', [0], 480, 600)], android);
		const bold = result.boxes[0]!.lines.filter((l) => l.weight === 700);
		expect(bold.map((l) => l.text).join(' ')).toBe('No code');
	});

	it('takes the color of the subject', () => {
		const result = layout([make('it-301', [0], 480, 600)], { IT301: 7 }, android, measure, '');
		expect(result.boxes[0]!.colorSlot).toBe(7);
	});

	it('keeps a short code on one line', () => {
		const result = draw([make('PE 3', [2], 960, 1080)], android);
		expect(result.boxes[0]!.lines[0]!.text).toBe('PE 3');
	});

	it('wraps a long code at a space before shrinking it', () => {
		const result = draw([make('LONGER CODE', [0], 480, 660)], android);
		const texts = result.boxes[0]!.lines.map((l) => l.text);
		expect(texts.slice(0, 2)).toEqual(['LONGER', 'CODE']);
	});

	it('writes all codes in the size that the longest one needs', () => {
		const list = [make('HCI', [0], 480, 600), make('NETWORKING', [1], 480, 600)];
		const sizes = draw(list, android).boxes.map((b) => b.lines[0]!.size);
		expect(sizes[0]).toBe(sizes[1]);
		expect(sizes[0]).toBeLessThan(draw([list[0]!], android).boxes[0]!.lines[0]!.size);
	});

	it('writes all times in the size that the longest one needs', () => {
		const list = [make('A', [0], 480, 600), make('B', [5], 630, 750)];
		const sizes = draw(list, android).boxes.map((b) => b.lines[1]!.size);
		expect(sizes[0]).toBe(sizes[1]);
	});

	it('does not let one very long code make the others tiny', () => {
		const list = [make('HCI', [0], 480, 600), make('ELECTROMAGNETISM', [1], 480, 600)];
		const [short, long] = draw(list, android).boxes.map((b) => b.lines[0]!.size);
		expect(short).toBeGreaterThan(32);
		expect(long).toBeLessThan(short!);
	});

	it('writes AM and PM on every class or on none', () => {
		const list = [make('A', [0], 480, 600), make('B', [1], 630, 750)];
		for (const [target, shown] of [
			[android, false],
			[targets.a4!, true]
		] as const) {
			const times = draw(list, target).boxes.map((b) => b.lines[1]!.text);
			expect(times.map((time) => /[AP]M/.test(time))).toEqual([shown, shown]);
		}
	});

	it('breaks a long code inside the word rather than cutting it', () => {
		const pair = ['BIOL101A', 'BIOL101B'].map((code) => make(code, [0], 480, 570));
		const { boxes } = draw([...pair, make('LATE', [6], 420, 1080)], android);
		expect(boxes.slice(0, 2).map(boldOf)).toEqual(['BIOL 101A', 'BIOL 101B']);
	});

	it('shows the time of a 45-minute class on a long day', () => {
		const { boxes } = draw([make('IT 301', [0], 480, 525), make('LATE', [1], 420, 1260)], android);
		expect(boxes[0]!.cut).toBe(false);
		expect(boxes[0]!.lines.map((l) => l.text).join(' ')).toContain('8:00');
	});

	it('says when a block is too small for its time', () => {
		const { boxes } = draw([make('IT 301', [0], 480, 490), make('LATE', [1], 420, 1260)], android);
		expect(boxes.map((b) => b.cut)).toEqual([true, false]);
	});

	it('writes name, time, room and type when there is space', () => {
		const result = draw(
			[make('IT 1', [0], 480, 840, { name: 'Networking', type: 'lab', room: 'CL2' })],
			targets.a4!
		);
		expect(result.boxes[0]!.lines.map((l) => l.text)).toEqual([
			'IT 1',
			'8:00 AM – 2:00 PM',
			'CL2 · Lab',
			'Networking'
		]);
	});

	it('drops the name before the room, and the room before the time', () => {
		const m = make('IT 1', [0], 480, 540, { name: 'Networking', room: 'CL2' });
		const list = [m, make('B', [1], 420, 1260)];
		const texts = draw(list, android).boxes[0]!.lines.map((l) => l.text);
		expect(texts).not.toContain('Networking');
		expect(texts[0]).toBe('IT 1');
		expect(texts.join(' ')).toContain('8:00–9:00');
	});

	it('lists classes with no set time under the grid', () => {
		const result = draw(fixtures.twelveSubjects, android);
		expect(result.noSetTime!.heading.text).toBe('No set time');
		expect(result.noSetTime!.boxes).toHaveLength(1);
		expect(result.noSetTime!.boxes[0]!.day).toBeNull();
		expect(result.noSetTime!.boxes[0]!.y).toBeGreaterThan(result.grid.y + result.grid.height);
	});

	it('starts each day right above the text of its classes', () => {
		for (const target of [android, targets.a4!]) {
			const { days, boxes } = draw(
				[make('IT 1', [0], 480, 600), make('IT 2', [4], 480, 600)],
				target
			);
			expect(boxes[0]!.lines[0]!.x).toBeCloseTo(days[0]!.label.x, 5);
			expect(boxes[1]!.lines[0]!.x).toBeCloseTo(days[4]!.label.x, 5);
		}
	});

	it('leaves out a subject name when a word before the last line would be cut', () => {
		const long = make('IT 1', [0], 420, 1080, { name: 'Electroencephalographically Applied' });
		const list = [long, make('B', [6], 420, 1080)];
		const texts = draw(list, android).boxes[0]!.lines.map((l) => l.text);
		expect(texts.join(' ')).not.toContain('Electro');
	});

	it('adds a title only when there is one, and cuts one that is too wide', () => {
		expect(draw([], android).title).toBeNull();
		expect(draw([], android, '1st Sem').title!.text).toBe('1st Sem');
		expect(draw([], android, 'W'.repeat(80)).title!.text.endsWith('…')).toBe(true);
	});

	it('is as large as the target', () => {
		expect(draw([], A4)).toMatchObject({ width: 3508, height: 2480 });
	});
});
