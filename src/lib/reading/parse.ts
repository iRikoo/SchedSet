import { newId } from '../schedule/id.ts';
import { subjectKey } from '../schedule/keys.ts';
import { LIMITS } from '../schedule/schema.ts';
import type { Meeting, ParseResult, ReadFlag, UnreadLine } from '../schedule/types.ts';
import { nameFrom, SECTION_START, shortName, takeCode } from './code.ts';
import { isHeaderText, readHeader, type Column } from './columns.ts';
import { readDays } from './days.ts';
import { findHeadings, readUnderDay, type Heading } from './headings.ts';
import { inferColumns, ONE } from './infer.ts';
import {
	daysBefore,
	pairUp,
	placeRooms,
	readRow,
	SECTION,
	TYPE,
	typeIn,
	type Slot
} from './row.ts';
import { isBreak, snippet, tidy } from './tidy.ts';
import { findLoneTimes, findTimes, hasPacked12 } from './times.ts';
import { PLAIN, type DocContext, type Line, type RowMeeting } from './types.ts';

type Draft = Omit<Meeting, 'id'>;
type Columns = (Column | null)[];

/** One line, once it has been read */
interface Row {
	/** null when the row has none */
	code: string | null;
	name: string;
	meetings: RowMeeting[];
	/** Holds something besides a code, name, type, section, day, time or room */
	other: boolean;
	/** Text in the room column of a row with nothing else in it */
	roomOnly?: string;
	nameOnly?: boolean;
}

const IGNORED =
	/^\W*(?:(?:grand |sub ?)?totals?\b|units?\b|(?:a|s)\.? ?y\.?(?=\W*\d{4})|(?:academic|school) year\b|(?:1st|2nd|3rd|first|second|third)? ?(?:semester|trimester|term)\b|print)/i;

/** What some schools write where others have a code. It says nothing about which class it is. */
const KIND = /^(?:core|applied|speciali[sz]ed|contextuali[sz]ed)(?: (?:subjects?|courses?))?$/i;

/** The name in "IT 11 - Networking 2", where a dash parts it from the code */
function nameAfterDash(text: string): string | null {
	const name = /^(?:[^-]*-\s+|-\s*)(\p{L}.*)$/u.exec(text.trim())?.[1];
	const bare = name?.replace(new RegExp(TYPE.source, 'gi'), '').replace(/[\s\-:,;(]+$/, '');
	return bare && !/\d{3}/.test(bare) ? bare.trim() : null;
}

const letters = (text: string) => /\p{L}/u.test(text);

function rowFromText(cells: readonly string[], ctx: DocContext): Row {
	const text = cells.join('  ');
	const read = readRow(text, ctx);
	const found = takeCode(read.head);
	const type = typeIn(read.head);
	if (!found) {
		const head = read.head
			.replace(new RegExp(TYPE.source, 'gi'), ' ')
			.replace(SECTION, ' ')
			.replace(/[^\p{L}\p{N}]+/gu, '');
		// BSTAT 1 is a subject and BSIT 1 a section, and nothing tells them apart
		const other = head !== '' || read.other !== '' || SECTION_START.test(read.head.trim());
		return { code: null, name: '', meetings: read.meetings, other };
	}
	// With real cells, the name is the first one after the code
	const at = cells.findIndex((cell) => takeCode(tidy(cell)));
	const own = at < 0 ? null : takeCode(tidy(cells[at]!))!.rest;
	const next = own !== null && cells.length > 1 && !nameFrom(own) ? cells[at + 1] : undefined;
	const usable = next && read.head.includes(tidy(next)) ? tidy(next) : undefined;
	const name = nameFrom(usable ?? found.rest);
	const meetings = type ? read.meetings.map((m) => ({ type, ...m })) : read.meetings;
	return { code: found.code, name, meetings, other: false };
}

/** A row under a day heading. Whatever names the class is its code, with or without a number. */
function rowUnderDay(cells: readonly string[], heading: Heading, ctx: DocContext): Row | null {
	const codeAt = (text: string) => takeCode(text)?.code ?? null;
	const read = readUnderDay(cells.filter(Boolean).join('  '), heading, codeAt, ctx);
	if (!read) return null;
	const type = typeIn(read.label);
	const meetings = type ? read.meetings.map((m) => ({ type, ...m })) : read.meetings;
	const found = takeCode(read.label);
	if (found) return { code: found.code, name: nameFrom(found.rest), meetings, other: false };
	const plain = read.label
		.replace(new RegExp(TYPE.source, 'gi'), ' ')
		.replace(/[\s\-:,;|()]+$/, '')
		.replace(/\s+/g, ' ')
		.trim();
	const label = plain || read.label;
	if (!letters(label)) return { code: null, name: '', meetings, other: false };
	if (label.length > LIMITS.code) return { code: null, name: label, meetings, other: true };
	return { code: label, name: '', meetings, other: false };
}

/** Gives the day of the heading to meetings that have none of their own */
function fillDays(
	meetings: readonly RowMeeting[],
	heading: Heading,
	ctx: DocContext
): RowMeeting[] {
	const read = heading ? readDays(heading, ctx) : null;
	return meetings.map((meeting) => {
		if (!read || meeting.days || meeting.noSetTime) return meeting;
		// Something was written there, and it could not be read
		if (meeting.flags.some((flag) => flag.field === 'days' && flag.raw)) return meeting;
		const flags = meeting.flags.filter((flag) => flag.field !== 'days');
		return { ...meeting, days: read.days, flags: [...read.flags, ...flags] };
	});
}

/** Asks about the words that were hard to see in a photo, when they hold something the class needs */
function markUnclear({ code, meetings }: Row, words: readonly string[]): RowMeeting[] {
	const within = (text: string | null | undefined) =>
		words.filter(
			(word) => /[\p{L}\p{N}]/u.test(word) && text?.split(/[\s()]+/).includes(tidy(word))
		);
	const times = words.filter(
		(word) => /\d[:.]?\d{2}|[AP]\.?M\b/i.test(word) && !/^\d\.0$/.test(word)
	);
	const days = words.filter((word) => readDays(tidy(word)));
	return meetings.map((meeting) => {
		const about = [
			[
				'start',
				meeting.noSetTime ? [] : times.filter((word) => !within(meeting.room).includes(word))
			],
			['days', days],
			['code', within(code)],
			['room', within(meeting.room)]
		] as const;
		const first = about.find(([, found]) => found.length);
		if (!first) return meeting;
		const raw = snippet([...new Set(about.flatMap(([, found]) => found))].join(' '));
		return { ...meeting, flags: [...meeting.flags, { kind: 'unclear', field: first[0], raw }] };
	});
}

/** Real subjects that look like a number was lost: Science, Technology and Society */
const ENDS_IN_S = /(?:^|[ -])STS$/i;
const MAY_END_IN_5 = /^(?!STS$)(?:[A-Z]{2,4}|[A-Z]{2,}[ -]?\d{1,2})S$/i;

/**
 * IT5 with no space is often read from a photo as ITS, and nothing in the picture tells them apart.
 * So it asks, but only when most other codes hold a number.
 */
function markFives(meetings: readonly Meeting[]) {
	const codes = [...new Set(meetings.map(({ code }) => code))];
	const suspects = codes.filter((code) => MAY_END_IN_5.test(code));
	// The ones in doubt say nothing about how the school writes its codes
	const others = codes.filter((code) => !suspects.includes(code) && !ENDS_IN_S.test(code));
	const numbered = others.filter((code) => /\d/.test(code));
	if (!numbered.length || numbered.length * 2 < others.length) return;
	// Written the way the other codes are
	const spaced = numbered.filter((code) => /[A-Z] \d/i.test(code)).length * 2 > numbered.length;
	for (const code of suspects) {
		const front = code.slice(0, -1);
		// The same 5 is sometimes read twice, as 5S
		const five = front.endsWith('5') ? front : `${front}${spaced && !/\d/.test(front) ? ' ' : ''}5`;
		// Its lab may have been read right
		const known = numbered.find((other) => subjectKey(other) === subjectKey(five));
		const doubt: ReadFlag = {
			kind: 'suspect-code',
			field: 'code',
			raw: code,
			options: [{ code: known ?? five }]
		};
		for (const meeting of meetings) {
			if (meeting.code !== code) continue;
			// One question about the code is enough
			const rest = meeting.flags.filter(({ field, raw }) => field !== 'code' || raw !== code);
			meeting.flags = [...rest, doubt];
		}
	}
}

const isBlank = (text: string) => /^[\s-]*$/.test(text);
const isNothing = (text: string) => /^(?:TB[AD]|N\/A|[\s-]+)$/i.test(text.trim());
const unread = (field: ReadFlag['field'], raw: string): ReadFlag => ({
	kind: 'unread',
	field,
	...(snippet(raw) && { raw: snippet(raw) })
});

/** Days and times that stand in columns of their own */
function slotsFrom(dayText: string, timeText: string, ctx: DocContext): Slot[] {
	const noDays = !dayText || isNothing(dayText);
	const noTime = !timeText || isNothing(timeText);
	if (noDays && noTime) {
		// Two empty cells say nothing. TBA or dashes say that nothing is set.
		if (!dayText && !timeText) return [];
		return [{ days: null, start: null, end: null, noSetTime: true, flags: [] }];
	}

	const days = noDays ? null : readDays(dayText, ctx, true);
	let times = noTime ? [] : findTimes(timeText, ctx);
	if (!times.length && !noTime) times = findLoneTimes(timeText);
	// The columns may be named the wrong way around, or one may hold both
	if ((!noDays && !days) || (!noTime && !times.length)) {
		const both = readRow(`${dayText} ${timeText}`, ctx).meetings;
		const whole = both.length > 0 && both.every((m) => m.days && m.start !== null);
		if (whole) return both.map((m) => ({ ...m }));
	}
	if (!times.length) {
		const flags = [unread('start', timeText), unread('end', timeText)];
		if (!days) flags.unshift(unread('days', dayText));
		return [
			{
				days: days?.days ?? null,
				start: null,
				end: null,
				flags: [...(days?.flags ?? []), ...flags]
			}
		];
	}
	return pairUp(days, times, noDays ? '' : dayText);
}

function rowFromColumns(cells: readonly string[], columns: Columns, ctx: DocContext): Row {
	const get = (column: Column) =>
		cells
			.filter((cell, i) => columns[i] === column && cell)
			.join(' ')
			.trim();
	const [start, end] = [get('start'), get('end')];
	const range =
		isNothing(start) && isNothing(end) ? start : [start, end].filter(Boolean).join(' - ');
	const timeText = get('time') || range;
	const dayText = get('days');
	const schedule = get('schedule');
	const roomText = get('room');

	let read: Slot[];
	let type = typeIn(get('type')) ?? typeIn(get('code')) ?? typeIn(get('name'));
	if (schedule && !dayText && !timeText) {
		const row = readRow(schedule, ctx);
		read = row.meetings.map((m) => ({ ...m }));
		type ??= typeIn(row.head);
		if (!read.length && isNothing(schedule)) {
			read = [{ days: null, start: null, end: null, noSetTime: true, flags: [] }];
		} else if (!read.length) {
			const flags = (['days', 'start', 'end'] as const).map((field) => unread(field, schedule));
			read = [{ days: null, start: null, end: null, flags }];
		}
	} else read = slotsFrom(dayText, timeText || schedule, ctx);

	if (read.length && roomText && (!isBlank(roomText) || /TBA/i.test(roomText))) {
		if (!/^N\/A$/i.test(roomText)) {
			for (const slot of read) delete slot.room;
			placeRooms(read, roomText.split(/\s*[\n/|;]\s*/).filter(Boolean), roomText);
		}
	}
	if (type) for (const slot of read) slot.type ??= type;

	const codeCell = get('code').replace(/\n/g, ' ');
	const nameCell = get('name').replace(/\n/g, ' ');
	const split = takeCode(codeCell);
	// PPD (LECTURE) leaves empty brackets
	const bare = codeCell.replace(new RegExp(TYPE.source, 'gi'), '').replace(/\(\s*\)/g, '');
	let code: string | null = bare.trim() || null;
	let name = nameCell;
	if (code && isNothing(code)) code = null;
	if (split) {
		const inside = nameAfterDash(split.rest) ?? nameFrom(split.rest);
		// "IT 301 - Networking" in one cell
		if (inside || code!.length > LIMITS.code) code = split.code;
		name ||= inside;
	} else if (code && !nameCell && /^\S.{0,18}\S\s+-\s+\p{L}{3}/u.test(code)) {
		// GEC-RPH - Readings in Philippine History
		const dash = code.search(/\s+-\s/);
		name = nameAfterDash(code.slice(dash)) ?? '';
		if (name) code = code.slice(0, dash);
	} else if (!columns.includes('code') && !code) {
		const first = cells.find((cell) => takeCode(cell));
		if (first) {
			code = takeCode(first)!.code;
			name ||= nameFrom(takeCode(first)!.rest);
		}
	}
	// Senior high subjects have no codes, only long names
	if (!columns.includes('code') && !code && letters(name)) code = shortName(name) || null;
	else if (code && code.length > LIMITS.code && !name) {
		// One word too long for a code is left as it is, and asked about
		name = code;
		code = shortName(code) || code;
	}
	const unknown = cells.some((cell, i) => columns[i] === null && letters(cell) && !typeIn(cell));
	const other = !code && (letters(nameCell.replace(TYPE, '')) || unknown);
	const filled = columns.filter((_, i) => cells[i]);
	const useful = filled.filter((column) => column !== 'ignored');
	const only = (column: Column) => useful.length > 0 && useful.every((c) => c === column);
	return {
		code,
		name: isNothing(name) ? '' : name.replace(/\((?:LEC|LAB)\)/i, '').trim(),
		meetings: read,
		other,
		...(only('room') && { roomOnly: roomText }),
		...(only('name') && { nameOnly: true })
	};
}

interface TidyLine {
	cells: string[];
	/** The columns that hold for this line, or null for free text */
	columns: Columns | null;
	header: boolean;
	photo: boolean;
	unclear: readonly string[];
	isBreak: boolean;
}

/** Finds the header rows, and gives every other line its columns */
function withColumns(lines: readonly Line[]): TidyLine[] {
	let found = findColumns(lines);
	if (!found.some(({ header }) => header)) {
		const real = found.filter((_, i) => lines[i]!.source !== 'space');
		const inferred = inferColumns(real.map(({ cells }) => cells));
		if (inferred) {
			const { columns, width } = inferred;
			found = found.map((line) => (line.cells.length === width ? { ...line, columns } : line));
		}
	}
	// Core, Applied and Specialized under "Course code" are no codes
	const plain = new Map<Columns, Columns>();
	for (const columns of new Set(found.map((line) => line.columns))) {
		const at = columns?.indexOf('code') ?? -1;
		if (!columns || at < 0 || !columns.includes('name')) continue;
		const codes = found
			.filter((line) => line.columns === columns && !line.isBreak && line.cells[at])
			.map(({ cells }) => cells[at]!);
		const most = (test: (code: string) => boolean) => codes.filter(test).length * 2 > codes.length;
		if (most((code) => /^\d{4,}$/.test(code))) {
			// The number of the class, with the code beside it: 512012, IT 11 - Networking 2
			const beside = columns.indexOf('name');
			const names = found.filter((line) => line.columns === columns && line.cells[beside]);
			const coded = names.filter(({ cells }) => takeCode(cells[beside]!)).length;
			if (coded * 2 <= names.length) continue;
			plain.set(
				columns,
				columns.map((column, i) => (i === at ? 'ignored' : i === beside ? 'code' : column))
			);
			continue;
		}
		if (!most((code) => KIND.test(code))) continue;
		plain.set(
			columns,
			columns.map((column) => (column === 'code' ? 'ignored' : column))
		);
	}
	return found.map((line) => {
		const columns = line.columns && plain.get(line.columns);
		return columns ? { ...line, columns } : line;
	});
}

/**
 * TIME may stand over two cells, the start and the end. The row of headings then has a blank cell
 * there, or is one cell shorter than the rows below it.
 */
function splitTime(columns: Columns, rows: readonly (readonly string[])[]): Columns {
	const at = columns.indexOf('time');
	const next = columns[at + 1];
	if (at < 0 || next === 'start' || next === 'end') return columns;
	const starts = rows.filter((cells) => ONE.test(cells[at] ?? ''));
	const pairs = starts.filter((cells) => ONE.test(cells[at + 1] ?? ''));
	if (pairs.length * 2 <= starts.length) return columns;
	return columns.toSpliced(at + 1, next === null ? 1 : 0, 'time');
}

function findColumns(lines: readonly Line[]): TidyLine[] {
	const texts = lines.map((line) => line.cells.map((cell) => tidy(cell.text)));
	let columns: Columns | null = null;
	/** The same, with a column for each cell of the rows below */
	let used: Columns | null = null;
	let source: Line['source'] | null = null;
	let after = false;
	return lines.map((line, i) => {
		const cells = texts[i]!;
		const seen = {
			cells,
			photo: line.source === 'photo',
			unclear: line.unclear ?? [],
			isBreak: isBreak(cells, line.source === 'photo')
		};
		const header = readHeader(cells);
		// A heading that could not be read in a photo: the first column names the class
		if (header && seen.photo && !header.includes('code')) header[0] ??= 'code';
		if (header) {
			// A second header row fills in the parts of a wide heading such as "Schedule"
			const above: Columns | null = after && source === line.source ? columns : null;
			const merged = above && header.map((column, i) => column ?? above[i] ?? null);
			columns = merged ?? header;
			for (let i = header.length; above && i < above.length; i++) columns[i] = above[i]!;
			const below = texts.filter((_, at) => at > i && lines[at]!.source === line.source);
			used = splitTime(columns, below);
			source = line.source;
			after = true;
			return { ...seen, columns: null, header: true };
		}
		// The second row of a heading may be too small to be one by itself: Day, Time, Room
		after = false;
		if (isHeaderText(cells.join(' '))) {
			columns = used = null;
			return { ...seen, columns: null, header: true };
		}
		const fits =
			used &&
			source === line.source &&
			cells.length > 1 &&
			// Without tabs an empty cell leaves no trace, so a shorter row can't be lined up
			(line.source === 'space'
				? cells.length === used.length
				: cells.length <= used.length || cells.slice(used.length).every((cell) => !cell));
		return { ...seen, columns: fits ? used : null, header: false };
	});
}

/** What the whole text gives away about how its days and times are written */
export function detectContext(lines: readonly Line[]): DocContext {
	return contextOf(withColumns(lines));
}

function contextOf(lines: readonly TidyLine[]): DocContext {
	const units: string[] = [];
	let packed12 = false;
	const note = (text: string) => {
		for (const unit of readDays(text)?.units ?? []) units.push(unit.raw);
	};
	for (const { cells, columns, header } of lines) {
		if (header) continue;
		const text = cells.join('  ');
		packed12 ||= hasPacked12(text);
		cells.forEach((cell, i) => columns?.[i] === 'days' && note(cell));
		for (const range of findTimes(text)) {
			const left = daysBefore(text, range.from, PLAIN);
			if (left) note(left.raw);
			else if (!range.weak) note(/^\s*([A-Za-z]+)(?=\s|$)/.exec(text.slice(range.to))?.[1] ?? '');
		}
	}
	return {
		usesH: units.includes('H'),
		usesSat: units.some((unit) => /^sat?/i.test(unit)),
		packed12
	};
}

/** Three or more days across, and times down the side */
function isGrid(lines: readonly TidyLine[]): boolean {
	const head = lines.findIndex(({ cells }) => {
		const parts = cells.length > 2 ? cells : cells.join(' ').split(' ');
		const days = parts.flatMap((part) => {
			const read = readDays(part);
			return read?.units.length === 1 ? [read.units[0]!.day] : [];
		});
		const others = parts.filter((part) => part && !readDays(part)).length;
		return new Set(days).size >= (cells.length > 2 ? 3 : 4) && others <= 1;
	});
	if (head < 0) return false;
	const timed = lines
		.slice(head + 1)
		.filter(({ cells }) => /^\d{1,2}(?::\d{2})?\s*(?:[AP]M)?\s*(?:-|to\b|$)/i.test(cells[0] ?? ''));
	return timed.length >= 2;
}

/** Fits what was read into a class. Nothing that is too long is cut without saying so. */
function classFrom(code: string, name: string, meeting: RowMeeting, paired = false): Draft {
	const { room, type, noSetTime, days, start, end } = meeting;
	const flags = [...meeting.flags];
	if (paired && !flags.some((flag) => flag.kind === 'pairing' && flag.field === 'days')) {
		flags.push({ kind: 'pairing', field: 'days' });
	}
	const draft: Draft = { code, days, start, end, flags };
	if (code.length > LIMITS.code) {
		draft.code = '';
		flags.push(unread('code', code));
	}
	if (name) {
		draft.name = name.length > LIMITS.name ? `${name.slice(0, LIMITS.name - 1).trim()}…` : name;
	}
	if (type) draft.type = type;
	if (noSetTime) draft.noSetTime = true;
	if (room && room.length > LIMITS.room) flags.push(unread('room', room));
	else if (room) draft.room = room;
	return draft;
}

/** Whether a line that gave no class still holds something that looks like a time */
const hasTime = (text: string) =>
	/(?<![\d:.])\d{1,2}:\d{2}(?![\d:])/.test(text) || /\d ?[AP]M\b/i.test(text);

/** Turns the lines of a paste into classes. `limit` is how many more the list can hold. */
export function parseSchedule(
	source: readonly Line[],
	limit: number = LIMITS.meetings
): ParseResult {
	const lines = withColumns(source);
	const result: ParseResult = { meetings: [], leftovers: [], ignoredCount: 0, layout: 'none' };
	if (isGrid(lines)) return { ...result, layout: 'grid' };
	const ctx = contextOf(lines);
	const headings = findHeadings(lines, (text) => takeCode(text) !== null, ctx);
	let heading: Heading | null = null;
	/** Words of the heading that were hard to see in a photo */
	let hidden: readonly string[] = [];

	const leave = (text: string, reason: UnreadLine['reason'], drafts: Draft[] = []) => {
		result.leftovers.push({ text, reason, drafts });
	};
	/** The class that a row with only a schedule belongs to */
	let above: { code: string; name: string; paired: boolean; classes: Meeting[] } | null = null;
	/** A code still waiting for its schedule */
	let waiting: { code: string; name: string; text: string } | null = null;
	const giveUp = () => {
		if (waiting) {
			const { code, name, text } = waiting;
			const nothing: RowMeeting = { days: null, start: null, end: null, flags: [] };
			leave(text, 'code-no-time', [classFrom(code, name, nothing)]);
		}
		waiting = null;
	};
	const add = (
		text: string,
		code: string,
		name: string,
		meetings: RowMeeting[],
		paired: boolean
	) => {
		const drafts = meetings.map((meeting) => classFrom(code, name, meeting, paired));
		const classes: Meeting[] = [];
		for (const draft of drafts) {
			if (result.meetings.length >= limit) leave(text, 'list-full', [draft]);
			else {
				const meeting = { id: newId(), ...draft };
				result.meetings.push(meeting);
				classes.push(meeting);
			}
		}
		return classes;
	};

	for (const [i, { cells, columns, header, photo, unclear, isBreak }] of lines.entries()) {
		if (header) continue;
		if (headings.has(i)) {
			heading = headings.get(i)!;
			hidden = unclear;
			above = null;
			continue;
		}
		const text = cells
			.filter(Boolean)
			.join('  ')
			.replace(/\s*\n\s*/g, ' / ');
		if (!text) continue;
		if (isBreak) {
			giveUp();
			above = null;
			result.ignoredCount++;
			continue;
		}
		const under = !columns && heading !== null ? rowUnderDay(cells, heading, ctx) : null;
		const row = columns ? rowFromColumns(cells, columns, ctx) : (under ?? rowFromText(cells, ctx));
		/** Which meetings have their day from the heading */
		let fromHeading: boolean[] = [];
		if (heading !== null) {
			const filled = fillDays(row.meetings, heading, ctx);
			fromHeading = filled.map((meeting, at) => under !== null || meeting !== row.meetings[at]);
			row.meetings = filled;
		}
		// The headings of a table are often white on a color, which hides them. Its first cell names the class.
		const guessed = photo && !columns && !row.code && row.meetings.some((m) => m.days);
		if (guessed && cells.length > 3 && letters(cells[0]!) && cells[0]!.length <= LIMITS.code) {
			row.code = cells[0]!;
			row.meetings = markUnclear(row, unclear.concat(row.code.split(' ')));
		} else if (unclear.length) row.meetings = markUnclear(row, unclear);
		if (hidden.length) {
			const flag: ReadFlag = { kind: 'unclear', field: 'days', raw: snippet(hidden.join(' ')) };
			for (const [at, meeting] of row.meetings.entries()) {
				if (fromHeading[at] && !meeting.flags.some(({ kind }) => kind === 'unclear')) {
					meeting.flags = [...meeting.flags, flag];
				}
			}
		}

		if (IGNORED.test(text) && !row.meetings.some((m) => m.days && m.start !== null)) {
			giveUp();
			above = null;
			result.ignoredCount++;
		} else if (
			// The rest of a page below the table, cut off
			row.code &&
			!/\d/.test(row.code) &&
			row.meetings.length &&
			row.meetings.every(({ start }) => start === null) &&
			((photo && row.code.length < 2) || row.code.split(' ').some((word) => unclear.includes(word)))
		) {
			giveUp();
			above = null;
			const { code } = row;
			const classes = row.meetings.map((meeting) => classFrom(code, row.name, meeting));
			leave(text, 'code-no-time', classes);
		} else if (row.meetings.length && row.code) {
			giveUp();
			const classes = add(text, row.code, row.name, row.meetings, false);
			above = { code: row.code, name: row.name, paired: false, classes };
		} else if (row.meetings.length && !row.other && (waiting || above)) {
			// Codes and times on lines of their own could have slipped by one, so they get a doubt
			const owner: { code: string; name: string; paired?: boolean } = waiting ?? above!;
			const paired: boolean = waiting !== null || above!.paired;
			// A code that was hard to see is asked about in every row it counts for
			const parts = owner.code.split(' ');
			const hard = above?.classes
				.flatMap(({ flags }) => flags)
				.filter(({ kind }) => kind === 'unclear')
				.flatMap(({ raw }) => raw?.split(' ') ?? [])
				.filter((word) => parts.includes(word));
			if (hard?.length) {
				const doubt: ReadFlag = { kind: 'unclear', field: 'code', raw: hard[0]! };
				for (const meeting of row.meetings) {
					if (meeting.flags.some(({ kind }) => kind === 'unclear')) continue;
					meeting.flags = [...meeting.flags, doubt];
				}
			}
			waiting = null;
			const classes = add(text, owner.code, owner.name, row.meetings, paired);
			above = { code: owner.code, name: owner.name, paired, classes };
		} else if (row.meetings.length) {
			giveUp();
			above = null;
			leave(
				text,
				'time-no-code',
				row.meetings.map((meeting) => classFrom('', row.name, meeting))
			);
		} else if (row.code) {
			giveUp();
			waiting = { code: row.code, name: row.name, text };
			above = null;
		} else if (row.nameOnly && above) {
			// A long name that went on in the next row
			for (const meeting of above.classes) {
				const name = `${meeting.name ?? ''} ${row.name}`.trim();
				if (name.length <= LIMITS.name) meeting.name = name;
			}
		} else if (row.roomOnly && above?.classes.at(-1)?.room?.match(/\([^)]*$/)) {
			const last = above.classes.at(-1)!;
			const room = `${last.room} ${row.roomOnly}`;
			if (room.length <= LIMITS.room) last.room = room;
			else {
				delete last.room;
				last.flags.push(unread('room', room));
			}
		} else if (hasTime(text)) {
			giveUp();
			above = null;
			leave(text, 'unknown-row');
		} else {
			// A subject without digits in its code looks like this, so nothing below may join the class above
			if (letters(text)) above = null;
			result.ignoredCount++;
		}
	}
	giveUp();
	// Two long names may begin the same way
	const named = result.meetings.filter(({ code, name }) => name && code === shortName(name));
	for (const meeting of named) {
		const { code, name, flags } = meeting;
		if (code === name || named.every((other) => other.code !== code || other.name === name))
			continue;
		flags.push(unread('code', name!));
	}
	if (lines.some(({ photo }) => photo)) markFives(result.meetings);
	if (result.meetings.length || result.leftovers.length) result.layout = 'list';
	return result;
}
