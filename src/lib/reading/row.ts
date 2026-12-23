import type { Day, ReadFlag } from '../schedule/types.ts';
import { readDays } from './days.ts';
import { snippet, tidy } from './tidy.ts';
import { findLoneTimes, findTimes } from './times.ts';
import { PLAIN, type DaysRead, type DocContext, type RowMeeting, type TimeRange } from './types.ts';

export interface RowRead {
	meetings: RowMeeting[];
	/** What stands before the first day or time: the code, the name, units and so on */
	head: string;
	/** Text after it that is not a type, section, room, day or time */
	other: string;
}

export const TYPE = /(?<![\w/-])(LEC(?:TURE)?|LAB(?:ORATORY)?)(?![\w/-])(?!\s*\d)\.?/i;
const TYPES = new RegExp(TYPE.source, 'gi');
/** BSIT-3A, BSCS 2, Sec. A, 3A. A code such as BSTAT 101 has more digits. */
export const SECTION = new RegExp(
	String.raw`(?<![\w-])(?:Sec(?:tion)?(?:[.:] ?| |(?=\d))[A-Z0-9-]{1,8}|BS[A-Z]{1,5}[ -]?[1-6](?!\d)-?[A-Z0-9]{0,2}|[1-6]-?[A-Z]\d?|[A-Z])(?![\w-])`,
	'gi'
);
/** BSIT 2-1, which would otherwise pass for a time beside a day */
const YEAR_SECTION = /(?<![\w-])BS[A-Z]{1,5}[ -]?\d ?- ?\d/gi;
const NOTHING = String.raw`TB[AD]|N\/A|-{1,4}`;

const ROOM_WORDS =
	'GYM(?:NASIUM)?|ONLINE|TBA|COMLAB|AVR|FIELD|COURT|POOL|LIBRARY|LABORATORY|QUADRANGLE';
const ROOM = new RegExp(
	String.raw`(?<![\w-])(?:(?:Rm|Room)\.? ?[A-Za-z0-9-]*\d[A-Za-z0-9-]*|(?!BS[A-Z]{1,5}[ -]?[1-6](?!\d))[A-Z][A-Za-z]{0,11}[ -]?\d{1,4}[A-Z]?(?:-\d{1,3}[A-Z]?)?|\d{3,4}[A-Z]?|(?:${ROOM_WORDS})(?: ?\d{1,3}[A-Z]?)?)(?![\w.-])`,
	'g'
);
const WORD_ROOM = new RegExp(String.raw`(?<![\w-])(?:${ROOM_WORDS})(?![\w-])`, 'gi');

/** A lab or room known by a name: Mac Lab, CISCO LAB, Lecture Hall */
export const NAMED_ROOM = new RegExp(
	String.raw`^(?!LEC\b|LAB\b)[^\d(),;/|]*[^\d(),;/|\s]\s+(?:LAB(?:ORATORY)?|ROOM|HALL|${ROOM_WORDS})\.?$`,
	'i'
);
const TEACHER = /^(?:sir|ma['’]?am|mr|mrs|ms|miss|dr|prof(?:essor)?|engr|teacher|instructor)\b/i;

const blank = (text: string) => ' '.repeat(text.length);

/** A place where a day code may begin or end: beside a space or one of these marks */
const EDGE = /[\s/,;:|()@]/;
const FARTHEST = 48;

interface Found extends DaysRead {
	from: number;
	to: number;
	raw: string;
}

/** The longest day code or list of days that ends right here */
export function daysBefore(text: string, at: number, ctx: DocContext): Found | null {
	// Only a short stretch is looked at, or a very long line would take minutes
	const near = text.slice(Math.max(0, at - FARTHEST), at);
	const to = at - (near.length - near.replace(/[\s,:;|@(-]+$/, '').length);
	// A slash is part of a list, so TTh / 1:00 is not a day beside a time
	if (text[to - 1] === '/') return null;
	// No day code has a digit in it
	const digit = near.search(/\d\D*$/);
	for (let from = at - near.length + digit + 1; from < to; from++) {
		if ((from > 0 && !EDGE.test(text[from - 1]!)) || EDGE.test(text[from]!)) continue;
		const raw = text.slice(from, to);
		const read = readDays(raw, ctx);
		if (read) return { ...read, from, to, raw };
	}
	return null;
}

function daysAfter(text: string, at: number, ctx: DocContext): Found | null {
	const from = at + /^[\s,:;|@(-]*/.exec(text.slice(at, at + FARTHEST))![0].length;
	const letters = /^\D*/.exec(text.slice(from, from + FARTHEST))![0].length;
	for (let to = from + letters; to > from; to--) {
		if ((to < text.length && !EDGE.test(text[to]!)) || EDGE.test(text[to - 1]!)) continue;
		const raw = text.slice(from, to);
		const read = readDays(raw, ctx);
		if (read) return { ...read, from, to, raw };
	}
	return null;
}

const unread = (field: ReadFlag['field'], raw = ''): ReadFlag => ({
	kind: 'unread',
	field,
	...(snippet(raw) && { raw: snippet(raw) })
});
const pairing = (field: 'days' | 'room', raw = '', options?: ReadFlag['options']): ReadFlag => ({
	kind: 'pairing',
	field,
	...(snippet(raw) && { raw: snippet(raw) }),
	...(options?.length && { options })
});

export interface Slot extends RowMeeting {
	flags: ReadFlag[];
}

/** Joins the days of one group to its times. More than one time is always worth a look. */
export function pairUp(
	days: Pick<DaysRead, 'days' | 'flags' | 'parts'> | null,
	times: readonly Pick<TimeRange, 'start' | 'end' | 'flags'>[],
	raw = ''
): Slot[] {
	return times.map(({ start, end, flags }, i) => {
		if (!days?.days) return { days: null, start, end, flags: [unread('days', raw), ...flags] };
		if (times.length === 1)
			return { days: days.days, start, end, flags: [...days.flags, ...flags] };
		const inOrder = days.parts.length === times.length;
		const own: Day[] = inOrder ? days.parts[i]! : days.days;
		const doubts = inOrder ? [] : days.flags;
		return { days: own, start, end, flags: [pairing('days', raw), ...doubts, ...flags] };
	});
}

/** The rooms written in a piece of text, and the text without them */
function takeRooms(text: string): { rooms: string[]; listed: boolean; rest: string } {
	const found = [...text.matchAll(ROOM), ...text.matchAll(WORD_ROOM)]
		.map((match) => ({ from: match.index, to: match.index + match[0].length }))
		.sort((a, b) => a.from - b.from || b.to - a.to);
	const spans: { from: number; to: number }[] = [];
	for (const span of found) {
		const last = spans.at(-1);
		if (last && span.from < last.to) continue;
		// "Bldg 3 Rm 204" is one room
		if (last && /^\s*,?\s*$/.test(text.slice(last.to, span.from))) {
			const both = [text.slice(last.from, last.to), text.slice(span.from, span.to)];
			if (/^(Rm|Room)/i.test(both[1]!) || /^(Bldg|Building)/i.test(both[0]!)) {
				last.to = span.to;
				continue;
			}
		}
		spans.push(span);
	}
	let rest = text;
	for (const { from, to } of spans) {
		rest = rest.slice(0, from) + blank(text.slice(from, to)) + rest.slice(to);
	}
	const listed = spans.every(
		({ from }, i) => i === 0 || /^\s*[/,;\n&]\s*$/.test(text.slice(spans[i - 1]!.to, from))
	);
	return { rooms: spans.map(({ from, to }) => text.slice(from, to)), listed, rest };
}

/** Gives rooms to meetings: in order, one for all, or as written. Only the first is not a doubt. */
export function placeRooms(slots: Slot[], rooms: readonly string[], raw: string): void {
	if (!rooms.length) return;
	if (rooms.length === slots.length) {
		slots.forEach((slot, i) => (slot.room = rooms[i]!));
		return;
	}
	for (const slot of slots) {
		slot.room = rooms.length === 1 ? rooms[0]! : rooms.join('/');
		slot.flags.push(pairing('room', raw));
	}
}

/**
 * A room that only its place in the row gives away. Under a day heading the row is short and typed
 * by hand, so whatever stands in brackets after the time is the room, even "Not assigned".
 */
function namedRoom(tail: string, underDay: boolean): string | null {
	const inside = /\(([^()]*)\)/.exec(tail)?.[1]?.trim();
	const bare =
		underDay && inside === undefined ? tail.replace(/^[\s\-:,|@]+|[\s\-:,|]+$/g, '') : '';
	const text = inside || bare;
	if (!text || TEACHER.test(text) || readDays(text)) return null;
	if (NAMED_ROOM.test(text)) return text;
	if (!inside || !underDay || /[,;/|]/.test(text) || /^\d+(\.\d+)? ?units?$/i.test(text))
		return null;
	return TYPE.test(text) || !leftover(text) ? null : text;
}

function typeIn(text: string): 'lec' | 'lab' | undefined {
	const word = TYPE.exec(text)?.[1]?.toLowerCase();
	if (!word) return undefined;
	return word.startsWith('lec') ? 'lec' : 'lab';
}
export { typeIn };

/** Whatever is left once types and sections are taken out too */
const leftover = (text: string) =>
	text
		.replace(TYPES, blank)
		.replace(SECTION, blank)
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();

/** Rooms and types from the text after each meeting */
function finish(slots: Slot[], head: string, written: string[], underDay = false): RowRead {
	const named = written.map((tail) => namedRoom(tail, underDay));
	const tails = written.map((tail, i) => (named[i] ? tail.replace(named[i], blank) : tail));
	const headType = typeIn(head);
	const types = tails.map(typeIn);
	// "LEC T 1-2 LAB F 7-10" writes the type before each meeting, so each one sits a tail early
	if (headType && slots.length > 1 && types.some(Boolean) && !types.at(-1)) {
		types.unshift(headType);
		types.pop();
	}
	const read = tails.map((tail, i) => {
		const found = takeRooms(tail.replace(TYPES, blank));
		return named[i] ? { ...found, rooms: [named[i], ...found.rooms] } : found;
	});
	slots.forEach((slot, i) => {
		const type = types[i] ?? headType;
		if (type) slot.type = type;
	});

	// Days that belong to no time: what they mean is anyone's guess
	slots.forEach((slot, i) => {
		const stray = read[i]!.rest.match(/(?<![\w-])[A-Z][A-Za-z]{1,8}(?![\w-])/g) ?? [];
		const found = stray.find((word) => (readDays(word)?.units.length ?? 0) > 1);
		if (found && !slot.flags.some((flag) => flag.field === 'days')) {
			slot.flags.push({ kind: 'ambiguous-day', field: 'days', raw: snippet(found) });
		}
	});

	const have = read.filter(({ rooms }) => rooms.length);
	const last = read.at(-1)!;
	if (slots.length > 1 && have.length === 1 && last.rooms.length) {
		placeRooms(slots, last.rooms, tails.at(-1)!);
	} else {
		slots.forEach((slot, i) => {
			const { rooms, listed } = read[i]!;
			if (rooms.length === 1) slot.room = rooms[0]!;
			else if (rooms.length && listed) placeRooms([slot], rooms, tails[i]!);
			else if (rooms.length) {
				slot.room = rooms[0]!;
				const options = rooms.slice(1, 5).map((room) => ({ room }));
				slot.flags.push(pairing('room', tails[i]!, options));
			} else if (have.length) slot.flags.push(unread('room'));
		});
	}
	return {
		meetings: slots,
		head,
		other: read
			.map(({ rest }) => leftover(rest))
			.join(' ')
			.trim()
	};
}

/** No times at all: TBA, a day beside a TBA, or days alone */
function readTimeless(text: string, ctx: DocContext): RowRead | null {
	const token = String.raw`(?<![^\s|,;/(])(?:${NOTHING})(?![^\s|,;/)])`;
	const run = new RegExp(String.raw`${token}(?:[\s|,;/]+${token})*`, 'gi').exec(text);
	const marks = run?.[0].match(new RegExp(NOTHING, 'gi')) ?? [];
	const words = marks.some((mark) => !mark.startsWith('-'));

	// One dash is only punctuation, but two are an empty day and an empty time
	if (run && (words || marks.length > 1)) {
		const tail = text.slice(run.index + run[0].length);
		const beside = daysBefore(text, run.index, ctx);
		if (beside) {
			const flags = [...beside.flags, unread('start', run[0]), unread('end', run[0])];
			const slot: Slot = { days: beside.days, start: null, end: null, flags };
			return finish([slot], text.slice(0, beside.from), [tail]);
		}
		const slot: Slot = { days: null, start: null, end: null, noSetTime: true, flags: [] };
		const third = marks[2] && !marks[2].startsWith('-') ? marks[2] : '';
		return finish([slot], text.slice(0, run.index), [`${third} ${tail}`]);
	}

	// Letters that are surely days, such as MWF or Tues, with the time missing
	for (const match of text.matchAll(/(?<![\w-])[A-Za-z]{2,12}(?![\w-])(?!\s*\d)/g)) {
		const word = match[0];
		const read = /^(ms|mt|hs|ts|sa|su|we|mo|fr|tu|th|sun|sat|mon|wed|fri)$/i.test(word)
			? null
			: /^[A-Z]/.test(word) && readDays(word, ctx);
		if (!read || match.index === 0) continue;
		const flags = [...read.flags, unread('start'), unread('end')];
		const slot: Slot = { days: read.days, start: null, end: null, flags };
		return finish([slot], text.slice(0, match.index), [text.slice(match.index + word.length)]);
	}
	return null;
}

/** Reads the days, times, rooms and types written in one row of text */
export function readRow(source: string, ctx: DocContext = PLAIN, underDay = false): RowRead {
	const text = tidy(source);
	const none: RowRead = { meetings: [], head: text, other: '' };

	const sections = [...text.matchAll(YEAR_SECTION)];
	let all = findTimes(text, ctx).filter(
		({ from }) => !sections.some((s) => from >= s.index && from < s.index + s[0].length)
	);
	if (!all.length) {
		all = findLoneTimes(text).filter(
			({ from, to }) => daysBefore(text, from, ctx) || daysAfter(text, to, ctx)
		);
	}
	const sides = all.map((range) => ({
		range,
		left: daysBefore(text, range.from, ctx),
		right: daysAfter(text, range.to, ctx)
	}));
	const first =
		sides.find(({ range, left }) => !range.weak || left) ?? sides.find(({ right }) => right);
	if (!first) return readTimeless(text, ctx) ?? none;

	// Days come before their times or after them, and a row does not mix the two
	const before = !!first.left || !first.right;
	const kept: { range: TimeRange; days: Found | null }[] = [];
	for (const { range, left, right } of sides) {
		const days = before ? left : right;
		const previous = kept.at(-1);
		const listed = previous && /^\s*[/,;&\n]\s*$/.test(text.slice(previous.range.to, range.from));
		if (range.weak && !days && !listed) continue;
		kept.push({ range, days });
	}
	if (!kept.length) return readTimeless(text, ctx) ?? none;

	// F 8:00-9:00 TTh: the F is more likely a section
	const only = kept.length === 1 ? kept[0]! : null;
	if (only && first.left && first.right && only.range === first.range) {
		const { left, right } = first;
		const room = /^\s*\d/.test(text.slice(right.to));
		if (!room && left.raw.length === 1 && right.raw.length > 1) {
			const flag: ReadFlag = { kind: 'ambiguous-day', field: 'days', raw: snippet(text) };
			if (left.days) flag.options = [{ days: left.days }];
			only.days = { ...right, flags: [flag] };
		}
	}
	// 9:00-10:00 TH 204: a day and a room, or only a room
	if (only?.days && only.days.from > only.range.from && /^\s*\d/.test(text.slice(only.days.to))) {
		const next = text.slice(only.days.to);
		if (!only.days.flags.length) {
			const raw = snippet(only.days.raw + next);
			only.days = { ...only.days, flags: [{ kind: 'ambiguous-day', field: 'days', raw }] };
		}
	}

	const slots: Slot[] = [];
	for (let i = 0; i < kept.length;) {
		let next = i + 1;
		while (next < kept.length && !kept[next]!.days) next++;
		const group = kept.slice(i, next);
		const { days } = group[0]!;
		slots.push(
			...pairUp(
				days,
				group.map(({ range }) => range),
				days?.raw
			)
		);
		i = next;
	}

	const start = ({ range, days }: (typeof kept)[number]) =>
		Math.min(range.from, days?.from ?? range.from);
	const end = ({ range, days }: (typeof kept)[number]) => Math.max(range.to, days?.to ?? range.to);
	const tails = kept.map((item, i) =>
		text.slice(end(item), kept[i + 1] ? start(kept[i + 1]!) : undefined)
	);
	let head = text.slice(0, start(kept[0]!));
	// A TBA where the days should be
	head = head.replace(new RegExp(String.raw`(?<!\S)(?:${NOTHING})\s*$`, 'i'), '');
	return finish(slots, head, tails, underDay);
}
