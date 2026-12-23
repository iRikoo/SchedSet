import { describe, expect, it } from 'vitest';
import type { Gray } from './pixels.ts';
import { asDay, findWords, isClearer, settle, withPaleDays, type Mode } from './look.ts';
import type { Word } from './words.ts';

const say = (text: string, confidence: number) => ({ text, confidence });

describe('settle', () => {
	it('is sure when all readings agree', () => {
		const looks = [say('IT10', 88), say('IT10', 70)];
		expect(settle('code', say('IT 10', 41), looks)).toEqual(say('IT 10', 80));
	});

	it('keeps asking when the first reading said something else', () => {
		// Thin letters made a 2 out of the 3, twice
		const looks = [say('0100-0200', 90), say('0100-0200', 94)];
		expect(settle('time', say('01:00-03:00', 56), looks).confidence).toBeLessThan(80);
	});

	it('prefers what fits the column, and still asks', () => {
		const looks = [say('IT12', 35), say('mT12', 49)];
		expect(settle('code', say('m2', 71), looks)).toEqual(say('IT12', 35));
		expect(settle('code', say('ITS', 74), [say('ITS', 92), say('ITS', 94)]).confidence).toBe(79);
	});

	it('takes a day that was overlooked', () => {
		const looks = [say('MON', 96), say('MON', 95)];
		expect(settle('days', say('', 100), looks)).toEqual(say('MON', 80));
		expect(settle('days', say('', 100), [])).toEqual(say('', 100));
	});

	it('reads a small w and a double S as a day of one letter', () => {
		expect(settle('days', say('', 100), [say('w', 84), say('W', 85)])).toEqual(say('W', 80));
		expect(settle('days', say('', 100), [say('Ss', 45), say('S', 57)])).toEqual(say('S', 57));
	});
});

describe('asDay', () => {
	const word = (text: string): Word => ({ text, confidence: 90, x0: 0, y0: 0, x1: 9, y1: 9 });
	it.each([
		['FRIDAY', 'Friday', 90],
		['Tuesoay', 'Tuesday', 79],
		['wepnesDAY', 'Wednesday', 79],
		['vonoay', 'Monday', 79]
	])('takes %s for %s', (text, day, confidence) => {
		expect(asDay(word(text))).toMatchObject([{ text: day, confidence }]);
	});
	it.each(['today', 'LAB', 'Sonday', 'Holiday', '1'])('leaves %s alone', (text) => {
		expect(asDay(word(text))).toEqual([]);
	});
});

describe('isClearer', () => {
	const words = (...all: [string, number][]): Word[] =>
		all.map(([text, confidence]) => ({ text, confidence, x0: 0, y0: 0, x1: 9, y1: 9 }));
	it('takes a second look that shows as much and is surer', () => {
		const first = words(['T-ARCHI11', 40], ['MLH409', 90]);
		expect(isClearer(words(['T-ARCH111', 85], ['MLH409', 88]), first)).toBe(true);
		expect(isClearer(words(['T-ARCH1l1', 35], ['MLH409', 88]), first)).toBe(false);
		expect(isClearer(words(['MLH409', 95]), first)).toBe(false);
	});
	it('takes any look at a block that was missed, but not marks alone', () => {
		expect(isClearer(words(['T-ARCH114LA', 30], ['MLH409', 60]), words(['fa', 50]))).toBe(true);
		expect(isClearer(words(['-', 90]), words(['PE', 50]))).toBe(false);
	});
});

describe('withPaleDays', () => {
	const word = (text: string, x0: number, y0: number, confidence = 90): Word => ({
		text,
		confidence,
		x0,
		y0,
		x1: x0 + 60,
		y1: y0 + 24
	});
	const page = [word('m9n', 100, 41, 20), word('TUES', 300, 40), word('8:00', 0, 100)];

	it('adds the days that stand on a color, on the line of the others', () => {
		const pale = [word('MON', 100, 40), word('TUES', 302, 40), word('WED', 500, 42)];
		const text = withPaleDays(page, pale).map((one) => one.text);
		expect(text).toEqual(['TUES', '8:00', 'MON', 'WED']);
	});

	it('leaves days elsewhere, and what can hardly be read', () => {
		expect(withPaleDays(page, [word('MON', 100, 300), word('FRI', 700, 40, 20)])).toEqual(page);
	});
});

it('looks again at a weak cell only, and puts what it finds in its place', async () => {
	const blank: Gray = { width: 900, height: 200, data: new Uint8ClampedArray(180_000).fill(255) };
	// Something dark where the weak code stands
	for (let y = 82; y < 100; y++) blank.data.fill(0, y * 900 + 4, y * 900 + 40);
	const at = (text: string, x0: number, y0: number, confidence = 95): Word => ({
		text,
		confidence,
		x0,
		y0,
		x1: x0 + text.length * 12,
		y1: y0 + 24
	});
	const page = [
		...[at('Code', 0, 20), at('Days', 300, 20), at('Time', 500, 20)],
		...[at('mn', 0, 80, 50), at('TTh', 300, 80), at('7:00-9:00', 500, 80)]
	];
	const modes: Mode[] = [];
	const words = await findWords(
		{ ...blank, across: [], down: [], spans: [], strokes: [], tone: blank, light: blank },
		async (_, mode) => {
			modes.push(mode);
			return mode === 'line' ? [at('IT 11', 14, 14, 90)] : page;
		}
	);
	expect(modes).toEqual(['block', 'line', 'line']);
	const code = words.filter(({ x0 }) => x0 < 200).filter(({ y0 }) => y0 > 60);
	expect(code.map(({ text }) => text)).toEqual(['IT', '11']);
	expect(code.every(({ confidence }) => confidence < 80)).toBe(true);
});

it('looks again at a time beside a week, and only takes it when it is one', async () => {
	const blank: Gray = { width: 1000, height: 500, data: new Uint8ClampedArray(500_000).fill(255) };
	for (const y of [182, 282, 382]) {
		for (let row = y; row < y + 18; row++) blank.data.fill(0, row * 1000 + 20, row * 1000 + 120);
	}
	const at = (text: string, x0: number, y0: number, confidence = 95): Word => ({
		text,
		confidence,
		x0,
		y0,
		x1: x0 + text.length * 10,
		y1: y0 + 20
	});
	const across = [0, 80, 160, 240, 340, 440];
	const page = [
		...[at('MON', 300, 30), at('TUE', 550, 30), at('WED', 800, 30)],
		...[at('7:00-8:00', 20, 110), at('00000', 20, 180, 13), at('LUNCH', 20, 280)],
		...[at('10:00-11:00', 20, 380), at('IT', 300, 180), at('11', 330, 180)]
	];
	const looks = ['8:00-9:00', '8:00-9:00', 'LUNCH', 'LUNCH'];
	const strokes = across.map((y) => ({ y, x0: 0, x1: 1000 }));
	const words = await findWords(
		{
			...blank,
			across,
			down: [0, 200, 450, 700, 999],
			spans: [],
			strokes,
			tone: blank,
			light: blank
		},
		async (_, mode) =>
			mode === 'line'
				? [at(looks.shift()!, 14, 14, 90)]
				: mode === 'block' && looks.length === 4
					? page
					: []
	);
	expect(words.map(({ text }) => text)).toContain('8:00-9:00');
	expect(words.map(({ text }) => text)).toContain('LUNCH');
	expect(words.map(({ text }) => text)).not.toContain('00000');
});
