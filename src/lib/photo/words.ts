import { inferColumns } from '../reading/infer.ts';
import { columnOf, readHeader, type Column } from '../reading/columns.ts';
import { isDayCode, readDays } from '../reading/days.ts';
import type { Line } from '../reading/types.ts';
import { glyphsIn, type Box, type Cleaned, type Gray, type Span } from './pixels.ts';

/** A word found in a picture, and where it stands */
export interface Word extends Box {
	text: string;
	/** 0 to 100 */
	confidence: number;
}

/** A word read with less than this is worth a look */
export const SURE = 80;

export const median = (values: number[]) =>
	[...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** The day a text names, when it is nothing but one day written out: Mon, TUESDAY */
export function dayIn(text: string): string | null {
	const word = text.replace(/[^\p{L}]+/gu, '');
	if (word.length < 3 || word.length < text.trim().length - 2) return null;
	return readDays(word)?.units.length === 1 ? word : null;
}

/** Undoes the mix-ups that only a picture has. Marks at the edges are what is left of table lines. */
export function repair(text: string): string {
	return (
		text
			.replace(/^[|[\]{}\\_'"`‘’“”~=«»]+|[|[\]{}\\_"`“”~=«»]+$/g, '')
			// What becomes of the stars in IT 11***
			.replace(/(?<=\d[A-Z]?)[*™°®%"'”]+$/, '')
			// 1.00PM and 1;00
			.replace(/^(\(?\d{1,2})[.;,](\d{2})(?=\s?[AP]\.?M)/i, '$1:$2')
			.replace(/^(\(?\d{1,2});(\d{2})$/, '$1:$2')
			// HCl, lT and 1T: a capital I
			.replace(/(?<=^\(?[A-Z]*)l(?=[A-Z]*\)?$)/g, (l, _at, all: string) =>
				/[A-Z]/.test(all) ? 'I' : l
			)
			.replace(/^[1l|]T(?=\d{2,4}[A-Z]?$|$)/, 'IT')
			// Letters that run together: ImT11 and Im12
			.replace(/^I(?:mT?|T?m)(?=\d{1,3}[A-Z]?$|$)/, 'IT')
			// R2O4
			.replace(/(?<=\d)[oO](?=\d)/g, '0')
	);
}

/** A 5 after a space is taken for an S, so that "IT 5" becomes "ITS". Also read twice, as 5S. */
const FIVES = /^(?:S55|55S|5S5|SS5|5S|S5|SS|S)$/;
/** A space is at least this share of the height of the writing. Between letters there is less. */
const SPACE = 0.3;
/** And this many times as wide as the widest gap between the other letters */
const WIDER = 1.5;
/** And by this share of the height wider than letters stand apart elsewhere, as some are set wide */
const BEYOND = 0.15;
/** A number read by itself belongs to the letters before it. A space of a typewriter is this wide. */
const BESIDE = 1.6;

/**
 * The glyphs of a word, when there is one for every letter and digit it should have. Fewer means that
 * some touch, and more that the box holds something else: then the picture proves nothing.
 */
function lettersOf(picture: Gray, word: Box, count: number): Box[] | null {
	const glyphs = glyphsIn(picture, word);
	const high = Math.max(0, ...glyphs.map(({ y0, y1 }) => y1 - y0));
	const whole = glyphs.every(({ y0, y1 }) => y1 - y0 >= high * 0.7);
	return glyphs.length === count && high >= 8 && whole ? glyphs : null;
}

/** The widest that letters stand apart in this writing, as a share of its height, but for a few */
function spacingOf(picture: Gray, words: readonly Word[]): number | null {
	const gaps = words.flatMap((word) => {
		const text = repair(word.text);
		// What may hold a lost space tells nothing
		if (!/^[A-Z\d]{2,}$/.test(text) || /S5?$/.test(text)) return [];
		const glyphs = lettersOf(picture, word, text.length) ?? [];
		const high = Math.max(...glyphs.map(({ y0, y1 }) => y1 - y0));
		return glyphs.slice(1).map((glyph, i) => (glyph.x0 - glyphs[i]!.x1) / high);
	});
	if (gaps.length < 10) return null;
	return gaps.sort((a, b) => a - b)[Math.floor(gaps.length * 0.9)]!;
}

/** Every way to part a word into letters and a misread number. CSS may be CS 5 or C 55. */
const readingsOf = (text: string) =>
	Array.from({ length: Math.min(6, text.length) }, (_, at) => ({
		letters: text.slice(0, at),
		tail: text.slice(at)
	}))
		.filter(({ letters, tail }) => /^[A-Z]*$/.test(letters) && FIVES.test(tail))
		// ITS5 may well be ITS 5
		.filter(({ letters, tail }) => !letters || !/S5/.test(tail))
		// S, 5S and S5 are one glyph seen on the page. Two of them make 55.
		.map((one) => ({ ...one, digits: one.tail.length > 2 || one.tail === 'SS' ? '55' : '5' }));

/** No single letter or digit is this much wider than it is high. Two that touch may be. */
const isOne = ({ x0, x1, y0, y1 }: Box) => x1 - x0 <= (y1 - y0) * 0.95;

/**
 * Looks in the picture for the space that was lost before a number, and mends the words. Where the
 * picture does not show it clearly, they stay as they were, and so does how sure they are. How far
 * apart letters stand is told by all words of the `page`.
 */
export function partDigits(picture: Gray, words: readonly Word[], page = words): Word[] {
	const out: Word[] = [];
	const usual = spacingOf(picture, page);
	if (usual === null) return [...words];
	/** IS 1 has its number already */
	const isNumbered = (word: Word) =>
		words.some(
			(other) =>
				/^\d/.test(other.text) &&
				other.x0 > word.x0 &&
				other.x0 - word.x1 < tall(word) * BESIDE &&
				Math.abs(mid(other) - mid(word)) < tall(word) / 2
		);
	for (const word of words) {
		// A 5 may also be taken for a small s
		const text = repair(word.text).replace(/^([A-Z]{0,5})s$/, '$1S');
		const isDays = text.length > 1 && isDayCode(text);
		const readings = isDays || isNumbered(word) ? [] : readingsOf(text);
		const split = readings.flatMap(({ letters, digits }) => {
			if (!letters) return [];
			const glyphs = lettersOf(picture, word, letters.length + digits.length);
			if (!glyphs || !glyphs.slice(letters.length).every(isOne)) return [];
			const gaps = glyphs.slice(1).map((glyph, i) => glyph.x0 - glyphs[i]!.x1);
			const [space] = gaps.splice(letters.length - 1, 1);
			const high = Math.max(...glyphs.map(({ y0, y1 }) => y1 - y0));
			const least = high * Math.max(SPACE, usual + BEYOND);
			if (space! < Math.max(least, ...gaps.map((gap) => gap * WIDER))) return [];
			const part = (text: string, from: number, to: number): Word => ({
				...word,
				text,
				confidence: Math.max(word.confidence, SURE),
				x0: glyphs[from]!.x0,
				x1: glyphs[to - 1]!.x1
			});
			return [[part(letters, 0, letters.length), part(digits, letters.length, glyphs.length)]];
		})[0];
		const lone = readings.find(({ letters }) => !letters);
		if (split || !lone) {
			out.push(...(split ?? [word]));
			continue;
		}
		const { tail, digits } = lone;
		// The space was seen, but not what stands after it. Only letters just before make it a number.
		const before = out.at(-1);
		const code = before && repair(before.text);
		const near =
			before &&
			/^[A-Z]{1,5}$/.test(code!) &&
			!isDayCode(code!) &&
			word.x0 >= before.x1 - tall(word) * 0.2 &&
			word.x0 - before.x1 < tall(word) * BESIDE &&
			Math.abs(mid(word) - mid(before)) < tall(word) / 2;
		const glyphs = near ? lettersOf(picture, word, digits.length) : null;
		// A lone S may well be one, so it is only mended when it was doubtful anyway, and still asked about
		const alone = tail === 'S';
		if (
			!glyphs?.every(isOne) ||
			(alone && word.confidence >= SURE) ||
			(!alone && !lettersOf(picture, before!, code!.length))
		) {
			out.push(word);
		} else if (alone) {
			out.push({ ...word, text: digits });
		} else {
			out[out.length - 1] = { ...before!, confidence: Math.max(before!.confidence, SURE) };
			out.push({ ...word, text: digits, confidence: Math.max(word.confidence, SURE) });
		}
	}
	return out;
}

export interface Row {
	words: Word[];
	/** Height of its writing */
	height: number;
}

export const tall = ({ y0, y1 }: Word) => y1 - y0;
export const mid = ({ y0, y1 }: Word) => (y0 + y1) / 2;

/** The lines of writing in one cell, each from the left */
function linesOf(cell: readonly Word[], height: number): Word[][] {
	const lines: Word[][] = [];
	for (const word of [...cell].sort((a, b) => mid(a) - mid(b))) {
		const line = lines.at(-1);
		const same = line?.some(
			(other) => mid(word) - mid(other) < 0.6 * Math.max(height, tall(word), tall(other))
		);
		if (same) line!.push(word);
		else lines.push([word]);
	}
	return lines.map((line) => line.sort((a, b) => a.x0 - b.x0));
}

/** The words of one cell as they are read: line by line, and from the left */
export const inOrder = (cell: readonly Word[], height: number): Word[] =>
	linesOf(cell, height).flat();

/**
 * Joins words that stand side by side. Follows a tilt, because each word only looks at the next. How
 * much the picture leans is told by `all` its words, since a few of them may say anything.
 */
export function rowsOf(words: readonly Word[], all = words): Row[] {
	const height = median(all.map(({ y0, y1 }) => y1 - y0));
	const sorted = [...words].sort((a, b) => a.x0 - b.x0);
	const next = (word: Word, slope: number, reach: number, among: readonly Word[] = sorted) => {
		let best: Word | null = null;
		for (const other of among) {
			if (other === word || other.x0 < word.x1 - height * 0.4 || other.x0 - word.x1 > reach)
				continue;
			const drop = mid(other) - mid(word) - slope * (other.x0 - word.x0);
			if (Math.abs(drop) > 0.6 * Math.max(height, tall(word), tall(other))) continue;
			if (!best || other.x0 < best.x0) best = other;
		}
		return best;
	};

	// How much the picture leans, from words that are surely on one line
	const slopes = all.flatMap((word) => {
		const other = next(word, 0, height * 2, all);
		if (!other) return [];
		return [(other.y1 - word.y1) / Math.max(1, (other.x0 + other.x1 - word.x0 - word.x1) / 2)];
	});
	const chained = (among: readonly Word[], slope: number) => {
		const rows: Word[][] = [];
		const taken = new Set<Word>();
		for (const first of among) {
			if (taken.has(first)) continue;
			const row: Word[] = [];
			for (
				let word: Word | null = first;
				word && !taken.has(word);
				word = next(word, slope, Infinity, among)
			) {
				taken.add(word);
				row.push(word);
			}
			rows.push(row);
		}
		return rows;
	};
	// Words that stand close say little about it: a digit that hangs below its letters looks like a
	// lean, which grows on the way to the next column. The right one leaves the fewest rows.
	const page = [...all].sort((a, b) => a.x0 - b.x0);
	const leaning = median(slopes);
	const slope = chained(page, 0).length < chained(page, leaning).length ? 0 : leaning;

	const rows = chained(sorted, slope).map((words): Row => ({ words, height }));
	const top = ({ words: [first] }: Row) => mid(first!) - slope * first!.x0;
	return rows.sort((a, b) => top(a) - top(b));
}

/** Words with a wide gap between them stand in different cells */
export function cellsOf({ words, height }: Row): Word[][] {
	const cells: Word[][] = [];
	for (const word of words) {
		const last = cells.at(-1)?.at(-1);
		if (last && word.x0 - last.x1 < height * 1.1) cells.at(-1)!.push(word);
		else cells.push([word]);
	}
	return cells;
}

export const join = (words: readonly Word[]) =>
	words
		.map(({ text }) => text)
		.join(' ')
		// The dots of a colon are the first thing a blurry picture loses
		.replace(/(?<![\d:])(1[0-2]|[1-9])[ .]([0-5][05])(?= ?[AP]\.?M\b)/gi, '$1:$2')
		// The small letters of 21st, in the name of a subject that every senior high has
		.replace(/\b21[S5$][T71]?(?= CENTURY\b)/gi, '21ST');

/** Where one column ends and the next begins: the emptiest place between their two headings */
export function edgesOf(header: readonly Word[][], rows: readonly Word[][]): number[] {
	const spans = rows.flat().map(({ x0, x1 }) => [x0, x1] as const);
	const middle = (cell: readonly Word[]) => (cell[0]!.x0 + cell.at(-1)!.x1) / 2;
	return header.slice(1).map((cell, i) => {
		const [from, to] = [middle(header[i]!), middle(cell)];
		let best = { count: Infinity, x: from, size: 0 };
		const steps = 60;
		let run = { count: -1, start: from };
		for (let step = 0; step <= steps + 1; step++) {
			const x = from + ((to - from) * step) / steps;
			const count = step > steps ? -2 : spans.filter(([x0, x1]) => x0 <= x && x <= x1).length;
			if (count === run.count) continue;
			const size = x - run.start;
			if (
				run.count >= 0 &&
				(run.count < best.count || (run.count === best.count && size > best.size))
			) {
				best = { count: run.count, x: run.start + size / 2, size };
			}
			run = { count, start: x };
		}
		return best.x;
	});
}

/** Headings are often bold and wide: "Units Days" may look like one cell, and "Subject Code" like two */
const splitHeadings = (cells: Word[][], height: number) => {
	const joined: Word[][] = [];
	for (const cell of cells) {
		const last = joined.at(-1);
		const close = last && cell[0]!.x0 - last.at(-1)!.x1 < height * 2;
		if (close && columnOf(join([...last, ...cell]))) last.push(...cell);
		else joined.push([...cell]);
	}
	return joined.flatMap((cell) => {
		if (cell.length < 2 || columnOf(join(cell)) || !cell.every(({ text }) => columnOf(text))) {
			return [cell];
		}
		// Words of one heading stand closer than two headings do
		const parts: Word[][] = [];
		for (const word of cell) {
			const last = parts.at(-1);
			const close = last && word.x0 - last.at(-1)!.x1 < height * 0.6;
			if (close && columnOf(join([...last, word]))) last.push(word);
			else parts.push([word]);
		}
		return parts;
	});
};

/** In a column of times, two numbers side by side are one time: 02 30 and 04.00 */
const withColons = (text: string) =>
	text
		// 1lam and 11Tam: two ones
		.replace(/(?<!\d)1[1lIT|]{1,2}(?= ?[ap]\.?m)/gi, '11')
		.replace(/(?<![\p{L}\d])[1lI|] ?[1lITF|](?= ?[ap]\.?m)/gu, '11')
		// 02pin and 3:30pui
		.replace(/(?<=\d ?[ap])(?:in|ui|rn|nn)(?!\p{L})/giu, 'm')
		.replace(/(?<![\d:])([01]?\d|2[0-3])[ .;,]([0-5]\d)(?![\d:])/g, '$1:$2');

function lineOf(cells: readonly Word[][], columns: Layout['columns']): Line {
	const unclear = cells
		.flat()
		.filter((word) => word.confidence < SURE)
		.map(({ text }) => text);
	return {
		// A dash on its own at the edge is what is left of a table line
		cells: cells.map((cell, i) => {
			const text = join(cell).replace(/^[-–—] (?=.)|(?<=.) [-–—]$/g, '');
			const holds = columns[i]?.holds;
			if (holds === 'time' || holds === 'start' || holds === 'end')
				return { text: withColons(text) };
			// Mw, and a small w
			// The room LB GYM- A5 on two lines
			if (holds === 'room') return { text: text.replace(/(?<=\p{L})- (?=\w{1,4}$)/u, '-') };
			return { text: holds === 'days' && text.length < 3 ? text.toUpperCase() : text };
		}),
		source: 'photo',
		...(unclear.length && { unclear })
	};
}

/** Which part between the edges a place falls in */
export const part = (edges: readonly number[], at: number) =>
	edges.filter((edge) => edge < at).length;

/** A word's box is sometimes far too wide and lies over the next words. Those know where they begin. */
function trimmed(words: readonly Word[]): Word[] {
	return words.map((word) => {
		const inside = words.filter(
			(o) =>
				o !== word &&
				o.x0 > word.x0 + tall(word) / 2 &&
				o.x0 < word.x1 &&
				Math.abs(mid(o) - mid(word)) < tall(word) / 2
		);
		return inside.length ? { ...word, x1: Math.min(...inside.map(({ x0 }) => x0)) - 1 } : word;
	});
}

/** Whether some cells of a ruled table hold more than one line of writing */
export function isWrapped(words: readonly Word[], across: readonly number[]): boolean {
	if (across.length < 3) return false;
	return ruledRows(words, across).filter(({ lines }) => lines.length > 1).length > 1;
}

/** Adds the words that a second reading found where the first one saw nothing */
export function mergeWords(first: readonly Word[], second: readonly Word[], least = 60): Word[] {
	const free = (word: Word) =>
		!first.some((o) => o.x0 < word.x1 && word.x0 < o.x1 && o.y0 < word.y1 && word.y0 < o.y1);
	return [...first, ...second.filter((word) => word.confidence > least && free(word))];
}

/** One row, with its lines of writing. `band` counts the table lines above it, if they part the rows. */
interface Ruled {
	lines: Word[][];
	band: number | null;
}

const top = (line: readonly Word[]) => Math.min(...line.map(({ y0 }) => y0));
const bottom = (line: readonly Word[]) => Math.max(...line.map(({ y1 }) => y1));

/** Writing with much room above it is not in the same row: a title, or a note below the table */
function apart(lines: readonly Word[][], height: number): Word[][][] {
	const groups: { lines: Word[][]; y0: number; y1: number }[] = [];
	// Specks do not fill the room
	const isSpeck = (line: readonly Word[]) => line.every(({ text }) => text.length < 2);
	for (const line of lines) {
		if (isSpeck(line)) continue;
		const last = groups.at(-1);
		if (last && top(line) - last.y1 <= height * 2.5) {
			last.lines.push(line);
			last.y1 = Math.max(last.y1, bottom(line));
		} else groups.push({ lines: [line], y0: top(line), y1: bottom(line) });
	}
	// But a number may stand beside the rest of its row, a bit higher or lower
	for (const line of lines.filter(isSpeck)) {
		const [y0, y1] = [top(line), bottom(line)];
		const beside = groups.find(
			(group) => y0 - group.y1 < height * 0.6 && group.y0 - y1 < height * 0.6
		);
		if (beside) beside.lines.push(line);
		else groups.push({ lines: [line], y0, y1 });
	}
	return groups
		.sort((a, b) => a.y0 - b.y0)
		.map((group) => lines.filter((line) => group.lines.includes(line)));
}

/** How many times of the day a line of writing has */
const clocks = (line: readonly Word[]) =>
	(join(line).match(/\d{1,2}[:.]\d{2}|\d ?[ap]\.?m\b/gi) ?? []).length;

/** Rows as the lines of the table part them. A cell may hold several lines of writing. */
function ruledRows(words: readonly Word[], across: readonly number[]): Ruled[] {
	const table = words.filter(({ y0, y1 }) => y1 > across[0]! && y0 < across.at(-1)!);
	const left = Math.min(...table.map(({ x0 }) => x0));
	const height = median(words.map(({ y0, y1 }) => y1 - y0));
	const bands = Array.from({ length: across.length + 1 }, (_, band) => {
		const inside = words.filter((word) => part(across, mid(word)) === band);
		// A dash on its own says nothing
		return rowsOf(inside, words)
			.map(({ words }) => words)
			.filter((line) => line.some(({ text }) => /[\p{L}\p{N}]/u.test(text)));
	});
	const isWide = (line: Word[]) => cellsOf({ words: line, height }).length > 2;
	return bands.flatMap((lines, band): Ruled[] => {
		if (!lines.length) return [];
		const groups = apart(lines, height);
		const wide = groups.filter((group) => group.some(isWide));
		const row = nearest(wide.length ? wide : groups, band);
		return groups.flatMap((group) => rowsIn(band, group, group === row));
	});

	/** Which writing between two lines is the row: what is on the side of the table, or the most */
	function nearest(groups: Word[][][], band: number): Word[][] {
		const [above, below] = [bands[band - 1]?.some(isWide), bands[band + 1]?.some(isWide)];
		if (above && !below) return groups[0]!;
		if (below && !above) return groups.at(-1)!;
		return groups.reduce((a, b) => (b.flat().length > a.flat().length ? b : a));
	}

	function rowsIn(band: number, lines: Word[][], isRow: boolean): Ruled[] {
		// Above the first line and below the last one is no table. Two rows that both begin at the
		// left, or both have a time, are not one: a line between them was missed.
		const timed = lines.filter((line) => isWide(line) && clocks(line) > 1);
		const begins =
			timed.length > 1
				? timed
				: lines.filter((line) => line[0]!.x0 < left + height * 3 && line.length > 3);
		const loose = !isRow || band === 0 || band === across.length || begins.length > 1;
		const heights = lines.map((line) => median(line.map(mid)));
		const alone = (line: Word[]): Ruled => ({ lines: [line], band: null });
		if (!loose) {
			// A title in a frame with the headings stands right above them
			const head = lines.findIndex((line) =>
				readHeader(splitHeadings(cellsOf({ words: line, height }), height).map(join))
			);
			const isTitle = (i: number) => i < head && heights[head]! - heights[i]! > height * 1.3;
			return [
				...lines.filter((_, i) => isTitle(i)).map(alone),
				{ lines: lines.filter((_, i) => !isTitle(i)), band }
			];
		}
		if (band === 0 || begins.length < 2) return lines.map(alone);
		// The writing between two rows belongs to the nearer one
		const rows = lines.map(alone);
		const starts = rows.filter(({ lines: [line] }) => begins.includes(line!));
		const place = ({ lines: [line] }: Ruled) => median(line!.map(mid));
		return rows.filter((row) => {
			if (starts.includes(row)) return true;
			const far = (other: Ruled) => Math.abs(place(other) - place(row));
			const near = starts.reduce((a, b) => (far(b) < far(a) ? b : a));
			if (far(near) > height * 1.5) return true;
			near.lines.push(...row.lines);
			return false;
		});
	}
}

/**
 * A code, a name or a room may stand in a cell that reaches over several rows, one for each time of the class.
 * The line between those rows then stops short of it. Every one of the rows gets it.
 */
function spread(
	rows: readonly Ruled[],
	split: Word[][][],
	column: { at: number; from: number; to: number },
	spans: readonly (readonly Span[])[]
) {
	const { at, from, to } = column;
	const open = (i: number) => {
		const [band, next] = [rows[i]!.band, rows[i + 1]?.band];
		if (band === null || next !== band + 1 || !spans[band]) return false;
		// Several pixel rows of one line may tell of the same part
		const seen = Array.from({ length: 20 }, (_, n) => from + ((n + 0.5) * (to - from)) / 20);
		const lined = seen.filter((x) => spans[band]!.some(([x0, x1]) => x0 <= x && x <= x1));
		return lined.length < 6;
	};
	for (let i = 0; i < rows.length; i++) {
		const first = i;
		while (open(i)) i++;
		const group = split.slice(first, i + 1);
		const filled = group.filter((cells) => cells[at]?.length);
		if (group.length < 2 || !filled.length) continue;
		const words = filled.flatMap((cells) => cells[at]!).sort((a, b) => a.x0 - b.x0);
		const middles = words.map(mid);
		// In the middle of two rows, one half of "Comp 5" may count for each. With two lines of writing,
		// it is the line between them that was not seen.
		const level = Math.max(...middles) - Math.min(...middles) < tall(words[0]!) * 0.6;
		if (filled.length > 1 && !level) continue;
		const all = filled.length > 1 ? words : filled[0]![at]!;
		for (const cells of group) if (cells.length > at) cells[at] = all;
	}
}

/** Without specks and what is left of table lines */
export const usable = (found: readonly Word[]): Word[] =>
	trimmed(found)
		.map((word) => ({ ...word, text: repair(word.text) }))
		.filter(({ text }) => /[\p{L}\p{N}]/u.test(text) || /^[-–—(&]$/.test(text));

/** Where the lines of a table are */
export type Rules = Partial<Pick<Cleaned, 'across' | 'down' | 'spans'>>;

interface Layout {
	rows: Ruled[];
	/** The cells of every row */
	split: Word[][][];
	/** What the columns hold, and where each begins and ends. Empty without a row of headings. */
	columns: { holds: Column | null; from: number; to: number }[];
	/** Which row has the headings, or -1 */
	head: number;
	height: number;
}

/**
 * Under a row of headings, every word goes to the column it stands in, so an empty cell stays empty.
 * The table's own lines help, where there are any.
 */
function layOut(found: readonly Word[], { across = [], down = [] }: Rules): Layout {
	const words = usable(found);
	if (!words.length) return { rows: [], split: [], columns: [], head: -1, height: 0 };
	const height = median(words.map(({ y0, y1 }) => y1 - y0));
	const rows: Ruled[] =
		across.length > 2
			? ruledRows(words, across)
			: rowsOf(words).map(({ words }) => ({ lines: [words], band: null }));

	// Lines of writing in one row are put on top of each other, cell by cell
	const stack = ({ lines }: Ruled) => {
		const cells: Word[][] = [];
		for (const cell of lines.flatMap((words) => cellsOf({ words, height }))) {
			const [x0, x1] = [cell[0]!.x0, cell.at(-1)!.x1];
			const over = cells.find((other) => {
				const right = Math.max(...other.map((word) => word.x1));
				const left = Math.min(...other.map((word) => word.x0));
				return x0 < right && left < x1;
			});
			if (over) over.push(...cell);
			else cells.push(cell);
		}
		return cells.map((cell) => inOrder(cell, height)).sort((a, b) => a[0]!.x0 - b[0]!.x0);
	};
	const split = rows.map(stack);
	const inColumns = (row: Ruled, edges: readonly number[], count: number) => {
		const columns: Word[][] = Array.from({ length: count }, () => []);
		for (const word of row.lines.flat()) columns[part(edges, (word.x0 + word.x1) / 2)]?.push(word);
		return columns.map((cell) => inOrder(cell, height));
	};

	/** Whether a line runs on where the columns end: a title or a note, and no row of the table */
	const isFree = ({ lines, band }: Ruled, edges: readonly number[]) => {
		if (band !== null || lines.length > 1) return false;
		const line = lines[0]!;
		const filled = new Set(line.map((word) => part(edges, (word.x0 + word.x1) / 2))).size;
		const crossed = edges.filter((edge) =>
			line.some((word, i) => {
				if (word.x0 + height * 0.4 < edge && edge < word.x1 - height * 0.4) return true;
				const next = line[i + 1];
				return next && next.x0 - word.x1 < height * 0.6 && word.x1 <= edge && edge <= next.x0;
			})
		);
		return crossed.length > 0 && crossed.length * 2 >= filled - 1;
	};

	// With every line down in place, those are the columns. When one was missed, two would be joined.
	const most = median(split.filter((cells) => cells.length > 2).map((cells) => cells.length));
	let edges: readonly number[] = [];
	let head = -1;
	const [first, last] = [across[0] ?? Infinity, across.at(-1) ?? 0];
	const table = words.filter(({ y0, y1 }) => y1 > first && y0 < last);
	const between = down.filter(
		(x) =>
			table.some((word) => word.x1 < x + height / 2) &&
			table.some((word) => word.x0 > x - height / 2)
	);
	if (across.length > 2 && between.length > 1 && between.length + 1 >= most) {
		edges = between;
		// Below the last time and an empty band, the table is over
		const timed = rows.findLastIndex(({ lines }) => lines.some((line) => clocks(line) > 0));
		const end = rows.findIndex(
			({ band }, i) =>
				timed >= 0 && i > timed && band !== null && band - 1 > (rows[i - 1]!.band ?? band)
		);
		for (const [i, row] of rows.entries()) {
			if (split[i]!.length < 2) continue;
			if (isFree(row, edges) || (end >= 0 && i >= end)) {
				// Not to be taken for a row that fills every column
				if (split[i]!.length === edges.length + 1) split[i] = [split[i]!.flat()];
				continue;
			}
			split[i] = inColumns(row, edges, edges.length + 1);
			if (head < 0 && readHeader(split[i]!.map(join))) head = i;
		}
	} else {
		head = split.findIndex((cells) => readHeader(splitHeadings(cells, height).map(join)));
		if (head >= 0) {
			const headings = (split[head] = splitHeadings(split[head]!, height));
			const below = rows.slice(head + 1).flatMap(({ lines }) => lines);
			edges = edgesOf(headings, below);
			for (let i = head + 1; i < rows.length; i++) {
				if (split[i]!.length > 1) split[i] = inColumns(rows[i]!, edges, headings.length);
			}
		}
	}
	// Above the headings is no table, so every line of writing there is one by itself
	for (let i = head - 1; i >= 0; i--) {
		const lines = rows[i]!.lines.map((line): Ruled => ({ lines: [line], band: null }));
		rows.splice(i, 1, ...lines);
		split.splice(i, 1, ...lines.map(stack));
		head += lines.length - 1;
	}
	const known =
		head < 0 && edges.length ? inferColumns(split.map((cells) => cells.map(join))) : null;
	const holds = known?.columns ?? (head < 0 ? [] : readHeader(split[head]!.map(join))!);
	// The first column names the class, also when its heading could not be read
	if (holds.length && !holds.includes('code')) holds[0] ??= 'code';
	if (head >= 0 && across.length < 3) {
		// Without lines, a long name goes on in rows that have nothing else
		const wraps = (at: number, cell: Word[]) =>
			holds[at] === 'name' ||
			holds[at] === 'ignored' ||
			(holds[at] === 'code' && !holds.includes('name') && !/\d/.test(join(cell)));
		for (let i = head + 2; i < rows.length; i++) {
			const above = split[i - 1]!;
			if (above.length !== holds.length) continue;
			const cells = split[i]!.length > 1 ? split[i]! : inColumns(rows[i]!, edges, holds.length);
			const goesOn = cells.every((cell, at) => {
				if (!cell.length) return true;
				const gap = Math.min(...cell.map(mid)) - Math.max(...above[at]!.map(mid));
				return above[at]!.length > 0 && wraps(at, cell) && gap < height * 2.2;
			});
			if (!goesOn) continue;
			split[i - 1] = above.map((cell, at) => [...cell, ...(cells[at] ?? [])]);
			rows[i - 1]!.lines.push(...rows[i]!.lines);
			rows.splice(i, 1);
			split.splice(i--, 1);
		}
	}
	const left = Math.min(...words.map(({ x0 }) => x0));
	const right = Math.max(...words.map(({ x1 }) => x1));
	const columns = holds.map((column, i) => ({
		holds: column,
		from: edges[i - 1] ?? left - height / 2,
		to: edges[i] ?? right + height / 2
	}));
	return { rows, split, columns, head, height };
}

/** The lines of a schedule in a picture */
export function linesFromWords(found: readonly Word[], rules: Rules = {}): Line[] {
	const { rows, split, columns } = layOut(found, rules);
	for (const [at, { holds, from, to }] of columns.entries()) {
		if (holds === 'code' || holds === 'name' || holds === 'room') {
			spread(rows, split, { at, from, to }, rules.spans ?? []);
		}
	}
	return split.map((cells) => lineOf(cells, cells.length === columns.length ? columns : []));
}

/** A cell that a class depends on, and that was hard to read */
export interface WeakCell {
	holds: Column;
	/** What was read. The same objects as in `split`, so they are found again by their place. */
	words: Word[];
	box: Box;
}

/** The cells under the headings that deserve another look */
export function weakCells(found: readonly Word[], rules: Rules): WeakCell[] {
	const { rows, split, columns, head, height } = layOut(found, rules);
	const across = rules.across ?? [];
	const isWhen = (holds: Column | null | undefined) =>
		holds === 'days' || holds === 'time' || holds === 'start' || holds === 'end';
	/** How high a row stands: its day and time, because a long name goes on above or below them */
	const levels = split.map((cells) => {
		const when =
			cells.length === columns.length && cells.filter((_, at) => isWhen(columns[at]!.holds));
		const words = when && when.flat().length ? when.flat() : cells.flat();
		return median(words.map(mid));
	});
	const codeLine = (cell: readonly Word[]) =>
		linesOf(cell, height).find((line) => /\p{L}.*\d/u.test(join(line)));
	return split.slice(head + 1).flatMap((cells, i) => {
		const row = head + 1 + i;
		const { band } = rows[row]!;
		if (!columns.length || cells.length !== columns.length) return [];
		const classLike = cells.some((words, at) => words.length && isWhen(columns[at]!.holds));
		return cells.flatMap((all, at): WeakCell[] => {
			const { from, to } = columns[at]!;
			// Beside a number for every class, the code stands in front of the name
			const named = columns[at]!.holds === 'name' && /^\p{Lu}{2,}[ -]?\d/u.test(join(all));
			const holds = named ? 'code' : columns[at]!.holds;
			if (!classLike || !holds || holds === 'ignored' || holds === 'name') return [];
			if (all.length) {
				// Only one line of writing can be read this way. In a longer cell, that is the one
				// with the code.
				const high = bottom(all) - top(all) + height * 0.3;
				const words = high < height * 2 ? all : holds === 'code' ? codeLine(all) : undefined;
				if (!words || words.every(({ confidence }) => confidence >= SURE)) return [];
				const box = {
					x0: Math.max(from + 2, Math.min(...words.map(({ x0 }) => x0)) - height),
					y0: top(words) - height * 0.15,
					x1: Math.min(to - 2, Math.max(...words.map(({ x1 }) => x1)) + height),
					y1: bottom(words) + height * 0.15
				};
				return [{ holds, words, box }];
			}
			// A class has both a day and a time, so an empty cell may have been overlooked
			if (!isWhen(holds)) return [];
			const level = levels[row]!;
			// Up to the lines of the table, or halfway to the next rows
			const up = band ? across[band - 1]! + 4 : (level + (levels[row - 1] ?? -Infinity)) / 2;
			const down =
				(band && across[band] ? across[band] - 4 : null) ??
				(level + (levels[row + 1] ?? Infinity)) / 2;
			const y0 = Math.max(up, level - height * 1.2);
			const y1 = Math.min(down, level + height * 1.2);
			return [{ holds, words: all, box: { x0: from + 4, y0, x1: to - 4, y1 } }];
		});
	});
}
