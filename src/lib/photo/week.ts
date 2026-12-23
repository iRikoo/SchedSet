import { shortName, takeCode } from '../reading/code.ts';
import { NAMED_ROOM } from '../reading/row.ts';
import { isBreak } from '../reading/tidy.ts';
import type { Line } from '../reading/types.ts';
import type { Box, Cleaned, Gray, Stroke } from './pixels.ts';
import {
	cellsOf,
	dayIn,
	edgesOf,
	inOrder,
	join,
	median,
	mid,
	part,
	rowsOf,
	SURE,
	tall,
	usable,
	type Word
} from './words.ts';

/** What the layouts of a week need to know about the picture */
export type Page = Pick<Cleaned, 'strokes' | 'tone' | 'down'>;

/** One class in the picture, as its lines of writing */
interface Entry {
	day: string;
	time: string;
	texts: string[];
	words: Word[];
	/** The time was not written there, but follows from where the class stands */
	placed?: boolean;
}

const TIME = String.raw`\d{1,2}(?:[:.]\d{2})?\s*(?:[AP]\.?\s?M\.?)?`;
const RANGE = new RegExp(`${TIME}\\s*(?:-|–|—|to)\\s*${TIME}`, 'i');
const LABEL = new RegExp(`^${TIME}(?:\\s*(?:-|–|—|to)\\s*${TIME})?$`, 'i');

const boxOf = (words: readonly Word[]): Box => ({
	x0: Math.min(...words.map(({ x0 }) => x0)),
	y0: Math.min(...words.map(({ y0 }) => y0)),
	x1: Math.max(...words.map(({ x1 }) => x1)),
	y1: Math.max(...words.map(({ y1 }) => y1))
});
const center = ({ x0, x1 }: Box) => (x0 + x1) / 2;

const hasWriting = (text: string) => /[\p{L}\p{N}]/u.test(text);

/** What a line or a round corner leaves behind may pass for a letter, but is far too low for one */
const isSpeck = (word: Word, height: number) => hasWriting(word.text) && tall(word) < height * 0.45;

/** Splits words into lines of writing, from the top. The marks around the writing are left out. */
function linesOf(words: readonly Word[], height: number): Word[][] {
	const lines: Word[][] = [];
	const solid = words.filter((word) => !isSpeck(word, height));
	for (const word of inOrder(solid, height)) {
		const line = lines.at(-1);
		const last = line?.at(-1);
		if (last && word.x0 >= last.x0 && Math.abs(mid(word) - mid(last)) < height * 0.6) {
			line!.push(word);
		} else lines.push([word]);
	}
	return lines.flatMap((line) => {
		const from = line.findIndex(({ text }) => hasWriting(text));
		if (from < 0) return [];
		const to = line.findLastIndex(({ text }) => hasWriting(text));
		const kept = line
			.slice(from, to + 1)
			.filter(({ text }) => hasWriting(text) || /^[-–—&]$/.test(text));
		return [
			kept.map((word, i) => {
				let { text } = word;
				if (!i) text = text.replace(/^[^\p{L}\p{N}(]+/u, '');
				if (i === kept.length - 1) text = text.replace(/[^\p{L}\p{N})/.,&-]+$/u, '');
				return { ...word, text };
			})
		];
	});
}

/** Whether there is a class in it, and not just a mark that was taken for a letter */
const holdsClass = (words: readonly Word[]) =>
	words.some(({ text, confidence }) => {
		const size = text.replace(/[^\p{L}\p{N}]/gu, '').length;
		return size > 2 || (size > 0 && confidence >= SURE);
	});

/** Takes away a bracket at the edge of a line that has no other half: Online) */
function pairBrackets(all: readonly string[]): string[] {
	// Nothing puts brackets around a whole class
	const texts = all.map((text, i) => (i || text.includes(')') ? text : text.replace(/^\(/, '')));
	return texts.map((text, i) => {
		const opened = text.startsWith('(') && !texts.slice(i).join().includes(')');
		const closed =
			text.endsWith(')') &&
			!texts
				.slice(0, i + 1)
				.join()
				.includes('(');
		return text.slice(opened ? 1 : 0, closed ? -1 : undefined).trim();
	});
}

const looksLikeRoom = (text: string) =>
	/^\W*(?:room|rm|online|gym)\b/i.test(text) ||
	NAMED_ROOM.test(text) ||
	// 10706, 8603-A and CM RM 13609
	/^\d{3,5}(?:-[A-Z\d]{1,3})?$/i.test(text) ||
	/^[\p{L}. ]+\d{2,5}\b/u.test(text);

/** LAB 5, B 2 and CAS. It may be anything, unless it stands where the others have their room. */
const SHORT_ROOM = /^(?!(?:LEC|LAB)$)[A-Z]{1,5}(?:[ -]?\d{1,3}[A-Z]?)?$/;

/** Mr. Cruz. In slanted letters it may be read as Myr. or Mpr. */
const TITLED = /^(?:(?:mr|ms|mrs|dr|prof|engr|atty|sir|sr)\b|m\p{L}{0,2}[rs]\.)(?!\.? ?ed\b)/iu;
/** J. Santos, Prof. Cruz */
const looksLikeTeacher = (text: string) =>
	!/\d/.test(text) && (TITLED.test(text) || /^\p{Lu}{1,2}\. ?\p{Lu}\p{Ll}+/u.test(text));
/** Ms. Reyes/Mr. de la, with the rest of the name on the next line */
const GOES_ON = /(?:[/,&-]|(?:^|[\s/])(?:and|de|del|dela|la|los|san|sta|mr|ms|mrs)\.?)$/i;

interface Named {
	/** The lines without the names of teachers, which are not kept */
	texts: string[];
	teacher: boolean;
	/** How many lines stand below the teacher */
	below: number;
}

function withoutTeachers(all: readonly string[]): Named {
	const texts: string[] = [];
	let [teacher, open, below] = [false, false, 0];
	for (const [i, text] of all.entries()) {
		// At the top there is mostly a subject, such as MS Office
		const named = looksLikeTeacher(text) && (i > 0 || /^\p{L}{2,5}\. ?\p{L}/u.test(text));
		if (named || (open && !/\d/.test(text))) {
			[teacher, open, below] = [true, GOES_ON.test(text), 0];
			continue;
		}
		open = false;
		if (teacher) below++;
		texts.push(text);
	}
	// With nothing else in it, the name of the class was not seen
	return texts.length ? { texts, teacher, below } : { texts: [...all], teacher: false, below: 0 };
}

/** GEC ART, ECJE */
const SHORT = /^(?=.{2,8}$)[A-Z]{2,5}(?: [A-Z]{1,5})?$/;
const isShortCode = (text: string) =>
	takeCode(text)?.rest === '' || SHORT.test(text.replace('-', ' '));
const isCapital = (text: string) => text === text.toUpperCase();

/** Whether the first line is a code, and the name of the class only begins on the next one */
function startsWithCode([first = '', next]: readonly string[]): boolean {
	if (takeCode(first)?.rest === '') return true;
	return SHORT.test(first) && (next === undefined || !isCapital(next));
}

const joinLines = (texts: readonly string[]) =>
	texts
		.join(' ')
		// A word that goes on in the next line
		.replace(/(?<=\p{L})- (?=\p{Ll})/gu, '')
		.trim();

/**
 * Writes the classes as a table, which reads like any other. With `cells`, the texts stood in cells
 * of their own, and the first is always the code.
 */
function tableOf(entries: readonly Entry[], cells = false): Line[] {
	const cell = (text: string) => ({ text });
	const named = entries.map(({ texts }) =>
		withoutTeachers(pairBrackets(texts).filter((text) => text))
	);
	// "Malvar B" doesn't look like a room, but it stands where the others have theirs
	const last = named.filter(({ texts }) => texts.length > 1).map(({ texts }) => texts.at(-1)!);
	const pairs = named.filter(({ texts }) => texts.length === 2).map(({ texts }) => texts[0]!);
	const codes = pairs.filter((text) => takeCode(text)?.rest === '');
	// NSTP and GEC-STS, beside others that have a number
	const underCode = codes.length >= pairs.length / 3 ? pairs.filter(isShortCode) : [];
	const isShort = (text: string) => looksLikeRoom(text) || SHORT_ROOM.test(text);
	const roomLast =
		last.filter(looksLikeRoom).length > last.length * 0.6 ||
		(underCode.length > last.length / 2 && last.filter(isShort).length > last.length * 0.6);
	const taught = named.filter(({ teacher }) => teacher);
	const roomBelow = taught.filter(({ below }) => below === 1).length > taught.length * 0.6;
	const teacherNext =
		entries.filter(({ texts }) => looksLikeTeacher(texts.at(-2) ?? '')).length > entries.length / 2;

	const read = named.map(({ texts, teacher, below }) => {
		// What says that it is a room is one, and nothing after it matters
		const at = texts.findIndex((text) => /^(?:room|rm)\b|\brm\.? ?\d/i.test(text));
		const rest = at > 0 ? texts.slice(0, at + 1) : [...texts];
		const under = roomBelow && below === 1;
		const own = rest.length > 1 && (roomLast || under || looksLikeRoom(rest.at(-1)!));
		const place = own ? rest.pop()!.replace(/^(?:room|rm)\b[\s:.]*(?=.*\p{L})/iu, '') : '';
		if (rest.length > 1 && teacherNext && !teacher) rest.pop();
		return { rest, place };
	});
	const long = read.filter(({ rest }) => rest.length > 1);
	const coded = cells || long.filter(({ rest }) => startsWithCode(rest)).length > long.length / 2;

	const lines: Line[] = entries.map(({ day, time, words, placed }, i) => {
		const { rest, place } = read[i]!;
		// Mabini 205 - Lab
		const kind = /\s*[-–—(]\s*(lab|lec)(?:oratory|ture)?\.?\)?$/i.exec(place);
		const room = (kind ? place.slice(0, kind.index) : place).replace(/^\((.*)\)$/, '$1');
		const unclear = words.filter(({ confidence }) => confidence < SURE).map(({ text }) => text);
		if (placed && time) unclear.push(time);
		let code = rest[0] ?? '';
		let name = joinLines(rest.slice(1)).replace(/^\((.*)\)$/, '$1');
		if (!cells && rest.length > 1 && !startsWithCode(rest)) {
			// It stands where the others have their code, but doesn't look like one
			if (coded) unclear.push(...code.split(' '));
			else {
				const full = joinLines(rest);
				code = shortName(full) || full;
				name = code === full ? '' : full;
			}
		}
		return {
			cells: [code, name, kind?.[1] ?? '', day, time, room].map(cell),
			source: 'photo',
			...(unclear.length && { unclear })
		};
	});
	const header = ['Code', 'Description', 'Type', 'Days', 'Time', 'Room'].map(cell);
	return [{ cells: header, source: 'photo' }, ...lines];
}

const covers = ({ x0, x1 }: Stroke, x: number) => x0 <= x && x <= x1;

/** The day a heading names: MONDAY, MONDAY (ONLINE), or Day 1 */
const dayOf = (cell: readonly Word[]) => {
	const text = join(cell).replace(/\s*\([^)]*\)?$/, '');
	const counted = /^(day) ?([1-7])$/i.exec(text);
	return counted ? `${counted[1]} ${counted[2]}` : dayIn(text);
};

/** The headings of a week whose days stand side by side, from the left */
function daysAcross(rows: readonly Word[][][]): Word[][] | null {
	const head = rows
		.map((cells) => {
			// In narrow columns, the days may stand as close as the words of one cell
			const parted = cells.flatMap((cell) =>
				cell.every(({ text }) => dayIn(text)) ? cell.map((word) => [word]) : [cell]
			);
			const days = parted.filter(dayOf);
			// In a list, other things stand beside them
			return parted.length > cells.length && parted.length - days.length > 1
				? cells.filter(dayOf)
				: days;
		})
		.find((cells) => new Set(cells.map(dayOf)).size >= 3);
	return head?.sort((a, b) => a[0]!.x0 - b[0]!.x0) ?? null;
}

/** A cell of a week with lines, which may reach over several rows */
export interface Block extends Box {
	day: string;
	time: string;
	/** The lines and the times beside them leave no doubt */
	sure: boolean;
}

const CLOCK = /\d{1,2}[:.;]?\d{2}(?!\d) ?(?:[AP]\.? ?M\b\.?)?/gi;
const clocksIn = (text: string) => [...text.matchAll(CLOCK)].map(([found]) => found.trim());

/** A row of a week with lines */
interface Band {
	y0: number;
	y1: number;
	/** The times beside it: two, or more when a line was overlooked */
	times: string[];
	/** They were easy to read */
	clear: boolean;
}

/**
 * When the rows between the lines begin and end, in minutes. A row that has no time or a wrong one
 * gets it from the rows above and below. `sure` when nothing contradicts that.
 */
function rowTimes(bands: readonly Band[]) {
	const half = (text: string) => minutesOf([text])[0]!.start % 720;
	const seen = bands.map(({ times }) => times.map(half));
	const long = (minutes: readonly number[]) => (minutes.at(-1)! - minutes[0]! + 720) % 720;
	const whole = (minutes: readonly number[]) => minutes.length > 1 && minutes.length % 2 === 0;
	const usual = median(seen.filter(whole).map(long));
	// 10:00 - 17:00 between rows of an hour, or one that fits neither the row above nor the one below
	const fits = seen.map((minutes, i) => {
		if (!whole(minutes) || !long(minutes) || long(minutes) > usual * 4) return false;
		const [above, below] = [seen[i - 1], seen[i + 1]];
		if (!above?.length || !below?.length) return true;
		return above.at(-1) === minutes[0] || below[0] === minutes.at(-1);
	});
	const labelled = bands.filter((_, i) => fits[i]);
	if (labelled.length < 3 || labelled.length < bands.length * 0.6) return null;

	const texts = labelled.map(({ times }) => `${times[0]} - ${times.at(-1)}`);
	const minutes = minutesOf(texts);
	let sure = true;
	const rows = bands.map((band, i) => {
		const { y0, y1 } = band;
		const at = labelled.indexOf(band);
		if (at >= 0) return { y0, y1, from: minutes[at]!.start, to: minutes[at]!.end! };
		const next = labelled.findIndex((other) => other.y0 > y0);
		const own = seen[i]!;
		const above = next < 0 ? minutes.at(-1) : minutes[next - 1];
		const below = next < 0 ? undefined : minutes[next];
		// The first and the last row only have one beside them, and their own time for the other end
		const from = above?.end ?? (own.length ? below!.start - long([own[0]!, below!.start]) : NaN);
		const to = below?.start ?? (own.length ? from + long([from, own.at(-1)!]) : NaN);
		if (own.length === 1 && own[0] !== from % 720 && own[0] !== to % 720) sure = false;
		if (!above || !below) sure = false;
		return { y0, y1, from, to };
	});
	// Every line has a time above and below it, and those must agree
	sure &&= rows.every(
		({ from, to }, i) => from < to && to <= 1440 && (!i || rows[i - 1]!.to === from)
	);
	// From 7:00 to 12:00 and on to 5:00 there is only one way to read it
	const known =
		/[AP]\.? ?M/i.test(texts.join()) || (minutes[0]!.start < 720 && minutes.at(-1)!.end! > 720);
	return { rows, sure, known };
}

/**
 * The cells of a week with lines between the rows, and a time such as 7:00-7:30 beside each row. The
 * lines tell exactly which rows a class takes. null when the picture is something else.
 */
export function blocksOf(found: readonly Word[], { strokes, down }: Page): Block[] | null {
	const words = usable(found);
	const height = median(words.map(tall));
	const head = daysAcross(rowsOf(words).map((row) => cellsOf(row)));
	if (!head) return null;

	const middles = head.map((cell) => center(boxOf(cell)));
	const wide = Math.min(...middles.slice(1).map((x, i) => x - middles[i]!));
	const [first, last] = [middles[0]!, middles.at(-1)!];
	const left = down.filter((at) => at < first).at(-1) ?? first - wide / 2;
	const right = down.find((at) => at > last) ?? last + wide / 2;
	const columns: { x0: number; x1: number; day: string }[] = [];
	for (const [i, cell] of head.entries()) {
		const next = middles[i + 1];
		const between = next === undefined ? [] : down.filter((at) => at > middles[i]! && at < next);
		const x0 = columns.at(-1)?.x1 ?? left;
		const x1 = next === undefined ? right : (between[0] ?? (middles[i]! + next) / 2);
		columns.push({ x0, x1, day: dayOf(cell)! });
		// A column whose heading could not be read. Its day is asked for.
		const end = between.at(-1) ?? x1;
		if (end - x1 > wide / 2) columns.push({ x0: x1, x1: end, day: '' });
	}

	/** The lines that go through most of a column, from the top */
	const linesIn = (x0: number, x1: number) => {
		const ys: number[] = [];
		for (const s of [...strokes].sort((a, b) => a.y - b.y)) {
			if (Math.min(s.x1, x1) - Math.max(s.x0, x0) < (x1 - x0) * 0.4) continue;
			if (s.y - (ys.at(-1) ?? -Infinity) > height * 0.5) ys.push(s.y);
		}
		return ys;
	};
	const top = Math.max(...head.map((cell) => median(cell.map(mid))));
	const side = words.filter((word) => center(word) < left && mid(word) > top);
	const times = side.filter(({ text }) => /\d/.test(text));
	if (!times.length) return null;
	const rules = linesIn(Math.min(...times.map(({ x0 }) => x0)), left).filter((y) => y > top);
	const bands = rules.slice(1).map((y1, i): Band => {
		const y0 = rules[i]!;
		const inside = side.filter((word) => mid(word) > y0 && mid(word) < y1);
		return {
			y0,
			y1,
			times: clocksIn(join(inOrder(inside, height))),
			clear: inside.every(({ text, confidence }) => !/\d/.test(text) || confidence >= SURE)
		};
	});
	while (bands.length && !bands.at(-1)!.times.length) bands.pop();
	while (bands.length && !bands[0]!.times.length) bands.shift();
	const read = rowTimes(bands);
	if (!read) return null;
	const { rows, known } = read;
	const say = (value: number) => (known ? clock(value) : clock(value).replace(/ [AP]M/, ''));

	return columns.flatMap(({ x0, x1, day }) => {
		const [start, end] = [rows[0]!.y0, rows.at(-1)!.y1];
		const cuts = linesIn(x0, x1).filter((y) => y > start + height / 2 && y < end - height / 2);
		const all = [start, ...cuts, end];
		return all.slice(1).flatMap((y1, i): Block[] => {
			const y0 = all[i]!;
			const near = (a: number, b: number) => Math.abs(a - b) < height * 0.6;
			const begins = rows.find((row) => near(row.y0, y0));
			const ends = rows.find((row) => near(row.y1, y1));
			if (!begins || !ends || !(begins.from < ends.to))
				return [{ x0, y0, x1, y1, day, time: '', sure: false }];
			// The first and the last time have no other one to agree with
			const clear =
				(begins !== rows[0] || bands[0]!.clear) && (ends !== rows.at(-1) || bands.at(-1)!.clear);
			const time = `${say(begins.from)} - ${say(ends.to)}`;
			return [{ x0, y0, x1, y1, day, time, sure: read.sure && clear }];
		});
	});
}

/** Whether a text is nothing but a time, or two */
export const isTimeLabel = (text: string) => LABEL.test(text) && clocksIn(text).length > 0;

/**
 * The cells beside the rows of a week with lines where no clear time was read. They are small and all
 * alike, and without them nothing in the week has a time.
 */
export function weakTimes(
	found: readonly Word[],
	{ across, down }: Pick<Cleaned, 'across' | 'down'>
): { words: Word[]; box: Box }[] {
	const words = usable(found);
	const head = daysAcross(rowsOf(words).map((row) => cellsOf(row)));
	if (!head) return [];
	const first = center(boxOf(head[0]!));
	const top = Math.max(...head.map((cell) => median(cell.map(mid))));
	const right = down.filter((x) => x < first).at(-1);
	if (right === undefined) return [];
	const left = down.filter((x) => x < right).at(-1) ?? 0;
	const rules = across.filter((y) => y > top);
	const cells = rules.slice(1).map((y1, i) => {
		const box = { x0: left + 4, y0: rules[i]! + 4, x1: right - 4, y1: y1 - 4 };
		const inside = (word: Word) =>
			center(word) > left && center(word) < right && mid(word) > rules[i]! && mid(word) < y1;
		return { words: found.filter(inside), box };
	});
	const isClear = ({ words }: { words: Word[] }) =>
		words.length > 0 &&
		words.every(({ confidence }) => confidence >= SURE) &&
		isTimeLabel(join(inOrder(words, median(words.map(tall)))));
	// Without a single time beside it, this may be something else
	return cells.some(isClear) ? cells.filter((cell) => !isClear(cell)) : [];
}

/** A line that is only a time: (2:30 - 2:50) */
const OWN = new RegExp(
	String.raw`^\(? ?${CLOCK.source}\s*(?:-|–|—|to)?\s*${CLOCK.source} ?\)?$`,
	'i'
);

/** The minutes of a time such as 2:30, on the side of noon that is nearer to `around` */
function minutesNear(text: string, around: number): number {
	const early = minutesOf([text])[0]!.start % 720;
	return Math.abs(early - around) < Math.abs(early + 720 - around) ? early : early + 720;
}

/** 2:30 - 2:50 in a cell from 2:30 PM to 4:30 PM is in the afternoon too */
function periodWithin(text: string, around: string): { time: string; fits: boolean } {
	const own = clocksIn(text);
	const asWritten = own.join(' - ');
	if (!around) return { time: asWritten, fits: false };
	const { start, end } = minutesOf([around])[0]!;
	const middle = (start + end!) / 2;
	const [from, to] = [minutesNear(own[0]!, middle), minutesNear(own[1]!, middle)];
	const fits = from < to && from < end! && to > start;
	if (/[AP]\.? ?M/i.test(asWritten) || !/[AP]M/.test(around)) return { time: asWritten, fits };
	return { time: `${clock(from)} - ${clock(to)}`, fits };
}

/** The classes in one cell. Several may share it, each with a time of its own below its name. */
function classesIn(lines: readonly Word[][], { day, time, sure }: Block): Entry[] {
	const entry = (own: readonly Word[][], when: string, clear: boolean): Entry => ({
		day,
		time: when,
		texts: own.map(join),
		words: own.flat(),
		placed: !clear
	});
	const isTime = (line: readonly Word[]) => OWN.test(join(line));
	const count = lines.filter(isTime).length;
	const parts: Entry[] = [];
	let above: Word[][] = [];
	for (const line of lines) {
		if (!isTime(line)) above.push(line);
		else if (above.length) {
			const { time: own, fits } = periodWithin(join(line), time);
			const part = entry(above, own, fits);
			parts.push({ ...part, words: [...part.words, ...line] });
			above = [];
		}
	}
	if (!count || parts.length < count) {
		// A time without a name above it leaves open what belongs to what
		const names = lines.filter((line) => !isTime(line));
		return names.length ? [entry(names, time, sure && !count)] : [];
	}
	const before = parts.at(-1)!;
	before.texts.push(...above.map(join));
	before.words.push(...above.flat());
	// Below its time there may be a teacher, but also a class whose own time was not seen
	if (withoutTeachers(['-', ...above.map(join)]).texts.length > 1) before.placed = true;
	return parts;
}

/** The classes in the cells of a week with lines */
function fromBlocks(words: Word[], page: Page, height: number): Line[] | null {
	const entries = blocksOf(words, page)?.flatMap((block): Entry[] => {
		const { x0, x1, y0, y1 } = block;
		const own = words.filter((word) => {
			const [x, y] = [center(word), mid(word)];
			return x > x0 && x < x1 && y > y0 && y < y1;
		});
		const lines = linesOf(own, height);
		if (!/\p{L}/u.test(lines.map(join).join()) || !holdsClass(lines.flat())) return [];
		if (isBreak(lines.map(join), true)) return [];
		return classesIn(lines, block).filter(({ texts }) => !isBreak(texts, true));
	});
	return entries?.length ? tableOf(entries) : null;
}

/** The days stand side by side, and the classes of each below it */
function fromColumns(words: Word[], page: Page, height: number): Line[] | null {
	const rows = rowsOf(words).map((row) => cellsOf(row));
	const head = daysAcross(rows);
	if (!head) return null;
	const top = Math.max(...head.map((cell) => boxOf(cell).y1));
	const below = words.filter((word) => mid(word) > top);

	const labels = rows
		.flat()
		.filter((cell) => {
			const box = boxOf(cell);
			return box.y0 > top - height && box.x1 < center(boxOf(head[0]!)) && LABEL.test(join(cell));
		})
		.map((cell) => ({ box: boxOf(cell), text: join(cell) }));
	const left = Math.min(...head.map((cell) => boxOf(cell).x0));
	const axis = labels.filter(({ box }) => center(box) < left);
	const isGrid = axis.length > 2;
	const headings = isGrid ? [[{ ...head[0]![0]!, ...axis[0]!.box }], ...head] : head;
	const edges = edgesOf(
		headings,
		below.map((word) => [word])
	);

	const clusters = head.flatMap((cell, i) => {
		const column = i + (isGrid ? 1 : 0);
		const inside = below.filter((word) => part(edges, center(word)) === column);
		const groups: Word[][][] = [];
		for (const line of linesOf(inside, height)) {
			const before = groups.at(-1)?.at(-1);
			const [from, to] = [before ? boxOf(before).y1 : 0, boxOf(line).y0];
			const x = center(boxOf(line));
			const parted = page.strokes.some((s) => covers(s, x) && s.y > from - 2 && s.y < to + 2);
			const again = groups.at(-1)?.some((l) => RANGE.test(join(l))) && RANGE.test(join(line));
			if (!before || to - from > height * 1.8 || parted || again) groups.push([line]);
			else groups.at(-1)!.push(line);
		}
		return groups
			.filter((lines) => holdsClass(lines.flat()))
			.map((lines) => ({ day: dayOf(cell)!, lines }));
	});

	if (isGrid) return fromGrid(clusters, axis, page.tone, height);
	const entries = clusters.flatMap(({ day, lines }): Entry[] => {
		const texts = lines.map(join);
		const at = texts.findIndex((text) => RANGE.test(text));
		if (at < 0) return [];
		const time = RANGE.exec(texts[at]!)![0];
		const rest = texts[at]!.replace(time, '').trim();
		const others = texts.flatMap((text, i) => (i === at ? (rest ? [rest] : []) : [text]));
		return [{ day, time, texts: others, words: lines.flat() }];
	});
	return entries.length > 1 ? tableOf(entries) : null;
}

/** Minutes after midnight for the times down the side, which only ever go up */
function minutesOf(texts: readonly string[]): { start: number; end: number | null }[] {
	let last = -1;
	return texts.map((text) => {
		const read = [...text.matchAll(/(\d{1,2}?)(?:[:.;]?(\d{2}))?(?!\d)\s*([AP])?/gi)].map(
			(match) => {
				let value = (Number(match[1]) % 12) * 60 + Number(match[2] ?? 0);
				if (/p/i.test(match[3] ?? '')) value += 720;
				// Without AM or PM, a day starts in the morning and 1:00 comes after 12:00
				else if (!match[3] && (value < last || (last < 0 && value < 360))) value += 720;
				last = Math.max(last, value);
				return value;
			}
		);
		return { start: read[0]!, end: read[1] ?? null };
	});
}

const clock = (minutes: number) => {
	const hour = Math.floor(minutes / 60);
	const rest = String(minutes % 60).padStart(2, '0');
	return `${hour % 12 || 12}:${rest} ${hour % 24 < 12 ? 'AM' : 'PM'}`;
};

/**
 * Where the color around a line of writing ends, going up or down from it. null when it never does.
 * Between letters there is still some of that color, but none in the border right beside them.
 */
function edgeFrom({ width, height, data }: Gray, box: Box, way: -1 | 1) {
	const [x0, x1] = [Math.max(0, Math.round(box.x0)), Math.min(width - 1, Math.round(box.x1))];
	const [top, bottom] = [Math.max(0, Math.round(box.y0)), Math.min(height - 1, Math.round(box.y1))];
	const counts = new Uint32Array(66);
	for (let y = top; y <= bottom; y++) {
		for (let x = x0; x <= x1; x++) counts[(data[y * width + x]! >> 2) + 1]!++;
	}
	const near = (i: number) => (counts[i - 1] ?? 0) + counts[i]! + (counts[i + 1] ?? 0);
	let best = 1;
	for (let i = 2; i < 65; i++) if (near(i) > near(best)) best = i;
	let color = (best - 1) * 4 + 2;
	for (let y = way < 0 ? top - 1 : bottom + 1; y >= 0 && y < height; y += way) {
		let [sum, count] = [0, 0];
		for (let x = x0; x <= x1; x++) {
			const value = data[y * width + x]!;
			if (Math.abs(value - color) > 6) continue;
			sum += value;
			count++;
		}
		if (count < (x1 - x0 + 1) * 0.08) return y;
		// Shadows change it slowly
		color += (sum / count - color) * 0.2;
	}
	return null;
}

/** A height in the picture, and the time it stands for */
interface Point {
	y: number;
	at: number;
}

/**
 * Labels such as 7:00 - 8:00 say when their row begins and ends. The rows are as high as each other,
 * but may not take as long, and they meet halfway between two labels.
 */
function pointsOf(rows: readonly { y: number; start: number; end: number }[]): Point[] {
	const half = median(rows.slice(1).map(({ y }, i) => y - rows[i]!.y)) / 2;
	return rows.flatMap(({ y, start, end }, i) => {
		const [before, next] = [rows[i - 1], rows[i + 1]];
		const from = before?.end === start ? [] : [{ y: y - half, at: start }];
		return [...from, { y: next?.start === end ? (y + next.y) / 2 : y + half, at: end }];
	});
}

/** A time in a grid, and how much faster than usual the time goes there */
interface Reading {
	at: number;
	haste: number;
}

/** A class is a block, and the times down the side tell when it starts and ends */
function fromGrid(
	clusters: readonly { day: string; lines: Word[][] }[],
	axis: readonly { box: Box; text: string }[],
	tone: Gray,
	height: number
): Line[] | null {
	const labels = [...axis].sort((a, b) => a.box.y0 - b.box.y0);
	const minutes = minutesOf(labels.map(({ text }) => text));
	const rows = labels.map(({ box }, i) => ({ y: (box.y0 + box.y1) / 2, ...minutes[i]! }));
	const whole = rows.flatMap(({ end, ...row }) => (end === null ? [] : [{ ...row, end }]));
	const ranged = whole.length > 1 && whole.length > rows.length / 2;
	const points = ranged ? pointsOf(whole) : rows.map(({ y, start }) => ({ y, at: start }));
	const step = median(
		ranged
			? whole.map(({ start, end }) => end - start)
			: points.slice(1).map(({ at }, i) => at - points[i]!.at)
	);
	const paceAt = (i: number) =>
		(points[i + 1]!.at - points[i]!.at) / (points[i + 1]!.y - points[i]!.y);
	const pace = median(points.slice(1).map((_, i) => paceAt(i)));
	if (step <= 0 || !(pace > 0)) return null;
	const timeAt = (y: number): Reading => {
		const next = points.findIndex((point) => point.y > y);
		const i = next < 0 ? points.length - 1 : Math.max(0, next - 1);
		const own = ranged ? paceAt(Math.min(i, points.length - 2)) : pace;
		const here = own > 0 && own < Infinity ? own : pace;
		return { at: points[i]!.at + (y - points[i]!.y) * here, haste: Math.max(1, here / pace) };
	};

	const blocks: {
		day: string;
		lines: Word[][];
		from: Reading | null;
		to: Reading | null;
	}[] = [];
	for (const { day, lines } of clusters) {
		const box = boxOf(lines.flat());
		const [first, final] = [boxOf(lines[0]!), boxOf(lines.at(-1)!)];
		// A round corner may be read as a part of the letters below it
		const y0 = Math.max(first.y0, first.y1 - height * 1.2);
		const top = edgeFrom(tone, { ...box, y0, y1: first.y1 }, -1);
		const bottom = edgeFrom(tone, { ...box, y0: final.y0 }, 1);
		const [from, to] = [top, bottom].map((y) => (y === null ? null : timeAt(y))) as [
			Reading | null,
			Reading | null
		];
		const last = blocks.at(-1);
		// Two pieces of writing in one block
		const same =
			last?.day === day && last.from && from && Math.abs(last.from.at - from.at) < step / 4;
		if (same) last.lines.push(...lines);
		else blocks.push({ day, lines, from, to });
	}

	// A label stands on the line where its time begins, or in the middle of the row below that line
	const ends = blocks.flatMap(({ from, to }) => [from, to]).flatMap((time) => time?.at ?? []);
	const off = (value: number) => Math.abs(value - Math.round(value / step) * step);
	const middle =
		ends.filter((value) => off(value + step / 2) < off(value)).length > ends.length / 2;
	const shift = middle && !ranged ? step / 2 : 0;
	const snap = ({ at, haste }: Reading) => {
		const known = ranged && points.find((point) => Math.abs(point.at - at) < step * haste * 0.15);
		if (known) return known.at;
		const exact = at + shift;
		// In a row that takes longer than the others, a height says less about the time
		const size = [...(haste > 1.1 ? [] : [step]), step / 2, 15, 5].find((n) => {
			const near = Math.min(Math.min(n / 3, step * 0.22) * haste, n * 0.45);
			return n >= 5 && Math.abs(exact - Math.round(exact / n) * n) <= near;
		});
		return Math.round(exact / (size ?? 5)) * (size ?? 5);
	};
	const entries = blocks.map(({ day, lines, from, to }): Entry => {
		const time = from && to ? `${clock(snap(from))} - ${clock(snap(to))}` : '';
		return { day, time, texts: lines.map(join), words: lines.flat(), placed: true };
	});
	return entries.length ? tableOf(entries) : null;
}

/** The days stand below each other, and the classes of each beside it */
function fromSections(words: Word[], { strokes }: Page, height: number): Line[] | null {
	const middle = ({ y0, y1 }: Box) => (y0 + y1) / 2;
	/** The lines above and below a text. A line may be hidden for a part of it. */
	const reach = (box: Box) => {
		const lines = strokes
			.filter((s) => {
				const shared = Math.min(s.x1, box.x1) - Math.max(s.x0, box.x0);
				return covers(s, center(box)) || shared > height * 2;
			})
			.map(({ y }) => y);
		const at = middle(box);
		return {
			from: Math.max(-Infinity, ...lines.filter((y) => y < at)),
			to: Math.min(Infinity, ...lines.filter((y) => y > at))
		};
	};
	const chunks = rowsOf(words)
		.flatMap((row) => cellsOf(row))
		.map((cell) => ({
			words: cell,
			// 6:00 p pm
			text: join(cell).replace(/(?<=\d )[ap] (?=[ap]\.?m\b)/gi, ''),
			box: boxOf(cell)
		}));
	const times = chunks
		.filter(({ text }) => RANGE.test(text))
		.map((chunk) => ({ ...chunk, ...reach(chunk.box) }))
		.sort((a, b) => a.box.y0 - b.box.y0);
	if (times.length < 2) return null;
	const [first, right] = [
		Math.min(...times.map(({ box }) => box.x0)),
		Math.max(...times.map(({ box }) => box.x1))
	];
	const days = chunks
		.flatMap(({ words: all, text }) => {
			const day = all.find((word) => dayIn(word.text));
			// Next to a day there may be a stray mark, but no other writing
			return day && day.x1 < first && text.length < day.text.length + 4 ? [day] : [];
		})
		.sort((a, b) => a.y0 - b.y0);
	const beside = days.filter((day) =>
		times.some(({ box }) => Math.abs(middle(box) - mid(day)) < height * 1.5)
	);
	const names = new Set(days.map(({ text }) => dayIn(text)));
	if (beside.length < 2 || names.size !== days.length) return null;
	// In a list, every class has its code beside its day
	const listed = days.filter((day) =>
		chunks.some(
			({ box, text }) =>
				box.x1 < first &&
				(box.x1 < day.x0 || box.x0 > day.x1) &&
				Math.abs(middle(box) - mid(day)) < height / 2 &&
				/\p{L}{2}/u.test(text)
		)
	);
	if (listed.length * 2 >= days.length) return null;

	/** Where a day begins: at the longest line above it, or else at its own height */
	const begins = days.map((day, i) => {
		const above = i ? days[i - 1]!.y1 : -Infinity;
		const [line] = strokes
			.filter((s) => covers(s, center(day)) && s.y > above && s.y < day.y0 + height / 2)
			.sort((a, b) => b.x1 - b.x0 - (a.x1 - a.x0));
		return line && line.x1 - line.x0 > (day.x1 - day.x0) * 2 ? line.y : day.y0 - height;
	});

	// Writing between the same two lines belongs to one cell
	const cells: { from: number; to: number; words: Word[] }[] = [];
	for (const { words: own, text, box } of chunks) {
		if (box.x0 < right - height || RANGE.test(text)) continue;
		const { from, to } = reach(box);
		const same = cells.find((cell) => {
			const other = boxOf(cell.words);
			return cell.from === from && cell.to === to && other.x0 < box.x1 && box.x0 < other.x1;
		});
		if (same) same.words.push(...own);
		else cells.push({ from, to, words: [...own] });
	}
	const near = (a: number, b: number) => Math.abs(a - b) < height / 2;
	const entries = times.flatMap(({ text, box, words: own }): Entry[] => {
		const at = middle(box);
		const day = days[begins.filter((y) => y < at).length - 1];
		if (!day) return [];
		const time = RANGE.exec(text)![0];
		const after = text.slice(text.indexOf(time) + time.length).trim();
		const mine = cells
			.filter(({ from, to, words: inside }) => {
				// A cell may stand beside several times, when it begins with one and ends with another
				const lined = times.some((t) => near(t.from, from)) && times.some((t) => near(t.to, to));
				const { y0, y1 } = boxOf(inside);
				return lined ? from < at && at < to : at > y0 - height / 2 && at < y1 + height / 2;
			})
			.sort((a, b) => boxOf(a.words).x0 - boxOf(b.words).x0);
		const texts = mine.map((cell) => join(inOrder(cell.words, height)));
		return [
			{
				day: dayIn(day.text)!,
				time,
				texts: after ? [after, ...texts] : texts,
				words: [...own, ...mine.flatMap((cell) => cell.words), day]
			}
		];
	});
	return entries.length > 1 ? tableOf(entries, true) : null;
}

/**
 * The colored blocks of a week without lines, as wide as their day, where some writing was hard to
 * read. Between the blocks of other days it is easily missed.
 */
export function weakBlocks(found: readonly Word[], { tone }: Page): Box[] {
	const head = daysAcross(rowsOf(usable(found)).map((row) => cellsOf(row)));
	if (!head || head.length < 3) return [];
	const middles = head.map((cell) => center(boxOf(cell)));
	const under = Math.max(...head.flat().map(({ y1 }) => y1));
	const half = median(middles.slice(1).map((x, i) => x - middles[i]!)) / 2;
	const blocks: Box[] = [];
	for (const word of found) {
		if (mid(word) < under) continue;
		const day = middles.find((x) => Math.abs(center(word) - x) < half);
		if (day === undefined) continue;
		const inside = (box: Box) =>
			center(word) > box.x0 && center(word) < box.x1 && mid(word) > box.y0 && mid(word) < box.y1;
		if (word.confidence >= SURE || blocks.some(inside)) continue;
		const [y0, y1] = [edgeFrom(tone, word, -1), edgeFrom(tone, word, 1)];
		if (y0 === null || y1 === null || y1 - y0 > tone.height / 2) continue;
		blocks.push({ x0: day - half, x1: day + half, y0, y1 });
	}
	return blocks;
}

/**
 * The classes of a schedule that is laid out as a week: cards or blocks below the days, or a part for
 * each day. null when the picture is something else.
 */
export function weekFromWords(found: readonly Word[], page: Page): Line[] | null {
	const words = usable(found);
	if (!words.length) return null;
	const height = median(words.map(tall));
	return (
		fromBlocks(words, page, height) ??
		fromColumns(words, page, height) ??
		fromSections(words, page, height)
	);
}
