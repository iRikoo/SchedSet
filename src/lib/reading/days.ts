import type { Day, ReadFlag } from '../schedule/types.ts';
import { snippet } from './tidy.ts';
import { PLAIN, type DaysRead, type DocContext } from './types.ts';

/** Longest first, because a longer spelling of a day always wins over a shorter one */
const SPELLINGS: string[][] = [
	['monday', 'mon', 'mo', 'm'],
	['tuesday', 'tues', 'tue', 'tu', 't'],
	['wednesday', 'wed', 'we', 'w'],
	['thursday', 'thurs', 'thur', 'thu', 'th', 'h'],
	['friday', 'fri', 'fr', 'f'],
	['saturday', 'sat', 'sa', 's'],
	['sunday', 'sun', 'su']
];

interface Unit {
	day: Day;
	/** As written, so that TH and Th can be told apart */
	raw: string;
}

const sorted = (days: Iterable<Day>) => [...new Set(days)].sort((a, b) => a - b);
const span = (from: Day, to: Day) =>
	Array.from({ length: to - from + 1 }, (_, i) => (from + i) as Day);
const equal = (a: readonly Day[], b: readonly Day[]) => a.join() === b.join();

/** MTWThF as its days, or null unless it runs from Monday to Sunday without repeats */
function split(code: string): Unit[] | null {
	const units: Unit[] = [];
	const lower = code.toLowerCase();
	let at = 0;
	while (at < lower.length) {
		let found: Unit | null = null;
		for (const [day, spellings] of SPELLINGS.entries()) {
			const spelling = spellings.find((s) => lower.startsWith(s, at));
			if (!spelling) continue;
			// TH is always one unit, never Tuesday followed by H, and SU is always Sunday
			const next = lower[at + 1];
			if ((spelling === 't' && next === 'h') || (spelling === 's' && next === 'u')) continue;
			found = { day: day as Day, raw: code.slice(at, at + spelling.length) };
			break;
		}
		if (!found || found.day <= (units.at(-1)?.day ?? -1)) return null;
		units.push(found);
		at += found.raw.length;
	}
	return units.length ? units : null;
}

/** MM as M. Only for codes made of single letters, and always a doubt. */
function splitWithoutRepeats(code: string): Unit[] | null {
	if (!/^[MTWHFS]{2,8}$/.test(code)) return null;
	// Kept as TH, or its H would be taken for a letter of its own
	const letters = code.match(/TH|./g)!;
	const once = [...new Set(letters)].join('');
	return once === code ? null : split(once);
}

export const isDayCode = (text: string) => split(text) !== null;

const BREAK = /\s*(?:[/,&+;\n]|\band\b)\s*/i;

/**
 * Reads a day code, or a list or range of them. Gives null when the text is not days at all, so it
 * can also be used to look for them.
 */
export function readDays(
	text: string,
	ctx: DocContext = PLAIN,
	numbers = false
): (DaysRead & { units: Unit[] }) | null {
	const raw = snippet(text);
	const clean = text
		.replace(/\./g, '')
		.replace(/\s*-\s*/g, '-')
		.trim();
	if (!clean) return null;

	const doubt = (options: Day[][]): ReadFlag => {
		const flag: ReadFlag = { kind: 'ambiguous-day', field: 'days', raw };
		if (options.length) flag.options = options.map((days) => ({ days }));
		return flag;
	};

	// Some schools number their days. Day 1 is most likely a Monday, but that has to be asked.
	const numbered = /^day ?([1-7])$/i.exec(clean)?.[1];
	if (numbered) {
		const days = [(Number(numbered) - 1) as Day];
		return { days, parts: [days], units: [], flags: [doubt([])] };
	}

	if (/^(daily|every ?day)$/i.test(clean)) {
		const days = span(0, 4);
		return { days, parts: [days], units: [], flags: [doubt([span(0, 5), span(0, 6)])] };
	}

	if (numbers && /^[1-7](?:[-/,& ]*[1-7])*$/.test(clean)) {
		const found = clean.match(/\d/g)!.map((digit) => (Number(digit) - 1) as Day);
		const range = /^[1-7]-[1-7]$/.test(clean) && found[0]! < found[1]!;
		const days = range ? span(found[0]!, found[1]!) : sorted(found);
		const options = range && days.length > 2 ? [sorted(found)] : [];
		return { days, parts: found.map((day) => [day]), units: [], flags: [doubt(options)] };
	}

	// M-F, M-W. With more dashes, as in M-W-F, it is a list.
	const range = /^([a-z]+)-([a-z]+)$/i.exec(clean);
	if (range) {
		const [from, to] = [split(range[1]!), split(range[2]!)];
		if (from?.length === 1 && to?.length === 1) {
			const [a, b] = [from[0]!.day, to[0]!.day];
			const ends = sorted([a, b]);
			const all = a < b ? span(a, b) : ends;
			const whole = a === 0 && b >= 4;
			const days = whole ? all : ends;
			const other = whole ? ends : all;
			const flags = [doubt(equal(days, other) ? [] : [other])];
			return { days, parts: [[a], [b]], units: [...from, ...to], flags };
		}
	}

	const marked = clean.split(/-/).join('/');
	const spaced = !BREAK.test(marked) && /\s/.test(marked);
	const pieces = marked.split(spaced ? /\s+/ : BREAK).flatMap((piece) => piece.split(/\s+/));
	const read = pieces.map((piece) => {
		const units = split(piece);
		return units ? { units, repeats: false } : { units: splitWithoutRepeats(piece), repeats: true };
	});
	if (read.some((piece) => !piece.units)) return null;
	const units = read.flatMap((piece) => piece.units!);
	// "M W F" is a list. In "F TTh" the F is more likely a section.
	if (
		spaced &&
		(read.some((piece) => piece.units!.length > 1) ||
			units.some((unit, i) => i > 0 && unit.day <= units[i - 1]!.day))
	) {
		return null;
	}

	let days = sorted(units.map((unit) => unit.day));
	const options: Day[][] = [];
	let unsure = days.length < units.length || read.some((piece) => piece.repeats);
	// MTWTF: the second T is most likely a Thursday
	if (unsure && /T.*W.*T/.test(clean)) options.push(sorted([...days, 3]));

	if (ctx.usesH && units.some((unit) => unit.raw === 'TH') && !days.includes(1)) {
		options.push(days);
		days = sorted([...days, 1]);
		unsure = true;
	}
	if (units.some((unit) => unit.raw.toLowerCase() === 's')) {
		const swap = (list: Day[]) => sorted(list.map((day) => (day === 5 ? 6 : day)));
		if (units.length === 1) {
			// Beside a Sat, a lone S is more likely Sunday
			options.push(ctx.usesSat ? days : swap(days));
			if (ctx.usesSat) days = swap(days);
			unsure = true;
		} else if (ctx.usesSat) {
			options.push(swap(days));
			unsure = true;
		}
	}
	return {
		days,
		units,
		parts: read.map((piece) => piece.units!.map((unit) => unit.day)),
		flags: unsure ? [doubt(options)] : []
	};
}
