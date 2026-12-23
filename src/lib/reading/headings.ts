import { readDays } from './days.ts';
import { daysBefore, NAMED_ROOM, readRow } from './row.ts';
import { tidy } from './tidy.ts';
import { findLoneTimes, findTimes } from './times.ts';
import type { DocContext, RowMeeting } from './types.ts';

/** The days a heading stands for, as text. Empty when it is surely a heading, but not a readable one. */
export type Heading = string;

const letters = (text: string) => /\p{L}/u.test(text);

const DATE =
	/^(?:day ?\d+\W+)?(?:\p{L}{3,9}day\W+)?(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)\p{L}*\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/iu;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The day of the week of a date on a line of its own, as in the schedule of an exam: October 18, 2022 */
function dateIn(cells: readonly string[]): Heading | null {
	const text = cells.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
	const [, month, day, year] = DATE.exec(text) ?? [];
	if (!month) return null;
	const at = MONTHS.indexOf(month.slice(0, 3).toLowerCase());
	const date = new Date(Date.UTC(Number(year), at, Number(day)));
	return date.getUTCDate() === Number(day) ? WEEK[date.getUTCDay()]! : null;
}

/** Date: 24-12-2026 (Thursday), on top of a program for one day */
const DATED = /^date\b(?!.*(?:print|issue|generat|enrol)).*?\b(\p{L}{3,6}day)\W*$/iu;
/** DAY 1 of an exam, on a line of its own */
const NUMBERED = /^day ?\d{1,2}\W*$/i;

/** A day on a line of its own: Monday, *MON*, Tue & Thu, MWF. Null for any other line. */
export function headingIn(cells: readonly string[]): Heading | null {
	const filled = cells.filter(Boolean);
	const dated = DATED.exec(filled.join(' '))?.[1];
	if (dated && readDays(dated)) return dated;
	if (filled.length !== 1) return null;
	const text = filled[0]!
		.replace(/\([^)]*\)?\W*$/, '')
		.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')
		.replace(/\s+(?:class(?:es)?|sched(?:ule)?)$/i, '');
	if (!text || text.length > 40) return null;
	// "Mon Tue Wed" is the top of a weekly grid
	const listed = !/\s/.test(text) || /[/,&+]|\band\b/i.test(text);
	if (listed && (text.length > 2 || /^[A-Z]/.test(text)) && readDays(text)) return text;
	return /^(?!holiday)\p{L}{2,9}day$/iu.test(text) ? '' : null;
}

/** The times written in a row. Bare numbers such as 9-11 only count when there is nothing better. */
function timesIn(text: string, ctx: DocContext) {
	const ranges = findTimes(text, ctx);
	const strong = ranges.filter((range) => !range.weak);
	if (strong.length) return strong;
	// Not the section in BSIT 2A
	const lone = findLoneTimes(text).filter(({ from, to }) => /:|M$/i.test(text.slice(from, to)));
	return lone.length ? lone : ranges;
}

/**
 * The headings of a schedule that lists its classes under each day, by line. Empty when the days
 * that stand alone belong to something else, such as a code above them.
 */
export function findHeadings(
	lines: readonly { cells: readonly string[]; header: boolean }[],
	isCode: (text: string) => boolean,
	ctx: DocContext
): Map<number, Heading> {
	const found = new Map<number, Heading>();
	lines.forEach(({ cells, header }, i) => {
		const heading = header ? null : headingIn(cells);
		if (heading !== null) found.set(i, heading);
	});
	const joined = (i: number) => lines[i]?.cells.filter(Boolean).join(' ') ?? '';
	const dates = new Map(
		lines.flatMap(({ cells, header }, i) => {
			const day = header ? null : dateIn(cells);
			return day ? [[i, day] as const] : [];
		})
	);
	// One date alone may only tell when the page was printed, unless it is beside or below a Day 1
	const several = dates.size > 1;
	for (const [i, day] of dates) {
		if (several || /^day ?\d/i.test(joined(i)) || NUMBERED.test(joined(i - 1))) found.set(i, day);
	}
	// A Day 2 without a date that can be read must not keep the day of Day 1
	if ([...dates.keys()].some((i) => found.has(i))) {
		lines.forEach((_, i) => {
			if (NUMBERED.test(joined(i)) && !dates.has(i - 1)) found.set(i, '');
		});
	}
	const first = Math.min(...found.keys());
	if (!found.size) return found;

	const text = (i: number) => lines[i]!.cells.filter(Boolean).join(' ');
	const timed = (i: number) =>
		!lines[i]!.header && findTimes(text(i), ctx).some(({ weak }) => !weak);
	// A day after the first time closes the class above it
	for (let i = 0; i < first; i++) if (timed(i)) return new Map();
	// Code, day and time on three lines, unless the next line names a class of its own
	if (first > 0 && isCode(text(first - 1))) {
		const next = lines.findIndex((line, i) => i > first && !line.header);
		const at = next < 0 ? undefined : timesIn(text(next), ctx)[0]?.from;
		if (at === undefined || !letters(text(next).slice(0, at))) return new Map();
	}
	return found;
}

export interface RowUnderDay {
	/** What names the class: its code, its name or both */
	label: string;
	meetings: RowMeeting[];
}

/** Takes the class out of the text after a time: "HCI (Mac Lab)", "HCI - JPL 207" */
function splitAfter(text: string, codeAt: (text: string) => string | null): [string, string] {
	const after = text.replace(/^[^\p{L}\p{N}]+/u, '');
	const mark = /\s*\(|\s+[-|@]\s*|\s*[,|@]\s*/.exec(after);
	if (mark) return [after.slice(0, mark.index), after.slice(mark.index)];
	const code = codeAt(after);
	return code ? [code, after.slice(code.length)] : [after, ''];
}

/**
 * Reads a row that stands under a day. Null when it has no time, or has days of its own: then it
 * reads like any other row.
 */
export function readUnderDay(
	source: string,
	heading: Heading,
	codeAt: (text: string) => string | null,
	ctx: DocContext
): RowUnderDay | null {
	const text = tidy(source);
	const times = timesIn(text, ctx);
	const first = times[0];
	if (!first) return null;
	const own = daysBefore(text, first.from, ctx);
	if (own && own.raw.length > 1 && letters(text.slice(0, own.from))) return null;

	let label = text.slice(0, first.from);
	let rest = text.slice(first.from);
	// A bracket right after the time holds the room, so the name is missing
	const bracket = /^\s*\(/.test(text.slice(first.to));
	if (!letters(label) && times.length === 1 && !bracket) {
		const [name, tail] = splitAfter(text.slice(first.to), codeAt);
		if (letters(name) && !NAMED_ROOM.test(name)) {
			label = name;
			rest = `${text.slice(first.from, first.to)} ${tail}`;
		}
	}
	// The day goes in front of every time, so the rest reads like a row that has it written there
	const day = heading || 'Monday';
	for (const { from } of times.slice(1).reverse()) {
		const at = from - first.from;
		rest = `${rest.slice(0, at)}${day} ${rest.slice(at)}`;
	}
	const { meetings } = readRow(`${day} ${rest}`, ctx, true);
	if (!heading) {
		for (const meeting of meetings) {
			meeting.days = null;
			meeting.flags = [{ kind: 'unread', field: 'days' }, ...meeting.flags];
		}
	}
	label = label
		.replace(/^[^\p{L}\p{N}]+/u, '')
		.replace(/^\d{1,2}[.)]\s*/, '')
		.replace(/[\s\-:,;|(@/]+$/, '');
	return { label, meetings };
}
