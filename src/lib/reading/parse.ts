import { newId } from '../schedule/id.ts';
import { LIMITS } from '../schedule/schema.ts';
import type { Meeting, ParseResult, ReadFlag, UnreadLine } from '../schedule/types.ts';
import { isHeaderText, readHeader, type Column } from './columns.ts';
import { readDays } from './days.ts';
import { findHeadings, readUnderDay, type Heading } from './headings.ts';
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
import { snippet, tidy } from './tidy.ts';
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

/** Words before a number that make it something other than a subject code */
const NOT_CODE =
	/^(?:schedules?|scheds?|page|section|sec|block|year|yr|room|rm|bldg|building|units?|total|sem|semester|term|week|no|number|id|student|slots?|php|tel|date|age|lec|lab|lecture|laboratory|jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec|january|february|march|april|august|september|october|november|december)\b/i;
const CODE =
	/^(?:\d{1,6}[.)]? +)?((?:[A-Za-z]{2,10}|[A-Z])(?:[ -][A-Z]{1,8})?[ -]?\d{1,5}[A-Za-z]{0,3}(?:[-.]\d{1,2})?)(?=[\s,:;(/-]|$)/;
const SECTION_START = /^BS[A-Z]{1,5}[ -]?[1-6](?!\d)/i;

/** The code at the start of a row, and the text after it */
function takeCode(text: string): { code: string; rest: string } | null {
	const match = CODE.exec(text.trimStart());
	if (!match || NOT_CODE.test(match[1]!) || SECTION_START.test(match[1]!)) return null;
	// The letter in EEE 118-A is a section
	const rest = text.trimStart().slice(match[0].length);
	return { code: match[1]!, rest: rest.replace(/^-[A-Z0-9]{1,3}(?![\w-])/, '') };
}

/** The words before the first number, type or section. May miss a number that ends the name. */
function nameFrom(text: string): string {
	const words = text.replace(/^[\s\-:,;.(]+/, '').split(/\s+/);
	const kept: string[] = [];
	for (const word of words) {
		if (/\d/.test(word) || TYPE.test(` ${word} `) || /^sec(tion)?\.?$/i.test(word)) break;
		kept.push(word);
	}
	// A letter on its own at the end is a section
	if (kept.length > 1 && /^[A-Z]$/.test(kept.at(-1)!)) kept.pop();
	return kept.join(' ').replace(/[\s\-:,;(]+$/, '');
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
	let code: string | null = codeCell.replace(new RegExp(TYPE.source, 'gi'), '').trim() || null;
	let name = nameCell;
	if (code && isNothing(code)) code = null;
	if (split) {
		const inside = nameFrom(split.rest);
		// "IT 301 - Networking" in one cell
		if (inside || code!.length > LIMITS.code) code = split.code;
		name ||= inside;
	} else if (!columns.includes('code') && !code) {
		const first = cells.find((cell) => takeCode(cell));
		if (first) {
			code = takeCode(first)!.code;
			name ||= nameFrom(takeCode(first)!.rest);
		}
	}
	const unknown = cells.some((cell, i) => columns[i] === null && letters(cell) && !typeIn(cell));
	const other = !code && (letters(nameCell.replace(TYPE, '')) || unknown);
	const filled = columns.filter((_, i) => cells[i]);
	const only = (column: Column) => filled.length > 0 && filled.every((c) => c === column);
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
}

/** Finds the header rows, and gives every other line its columns */
function withColumns(lines: readonly Line[]): TidyLine[] {
	let columns: Columns | null = null;
	let source: Line['source'] | null = null;
	let after = false;
	return lines.map((line) => {
		const cells = line.cells.map((cell) => tidy(cell.text));
		const header = readHeader(cells);
		if (header) {
			// A second header row fills in the parts of a wide heading such as "Schedule"
			const above: Columns | null = after && source === line.source ? columns : null;
			const merged = above && header.map((column, i) => column ?? above[i] ?? null);
			columns = merged ?? header;
			for (let i = header.length; above && i < above.length; i++) columns[i] = above[i]!;
			source = line.source;
			after = true;
			return { cells, columns: null, header: true };
		}
		// The second row of a heading may be too small to be one by itself: Day, Time, Room
		after = false;
		if (isHeaderText(cells.join(' '))) {
			columns = null;
			return { cells, columns: null, header: true };
		}
		const fits =
			columns &&
			source === line.source &&
			cells.length > 1 &&
			// Without tabs an empty cell leaves no trace, so a shorter row can't be lined up
			(line.source === 'space'
				? cells.length === columns.length
				: cells.length <= columns.length || cells.slice(columns.length).every((cell) => !cell));
		return { cells, columns: fits ? columns : null, header: false };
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

	for (const [i, { cells, columns, header }] of lines.entries()) {
		if (header) continue;
		if (headings.has(i)) {
			heading = headings.get(i)!;
			above = null;
			continue;
		}
		const text = cells
			.filter(Boolean)
			.join('  ')
			.replace(/\s*\n\s*/g, ' / ');
		if (!text) continue;
		const row = columns
			? rowFromColumns(cells, columns, ctx)
			: (heading !== null && rowUnderDay(cells, heading, ctx)) || rowFromText(cells, ctx);
		if (heading !== null) row.meetings = fillDays(row.meetings, heading, ctx);

		if (IGNORED.test(text) && !row.meetings.some((m) => m.days && m.start !== null)) {
			giveUp();
			above = null;
			result.ignoredCount++;
		} else if (row.meetings.length && row.code) {
			giveUp();
			const classes = add(text, row.code, row.name, row.meetings, false);
			above = { code: row.code, name: row.name, paired: false, classes };
		} else if (row.meetings.length && !row.other && (waiting || above)) {
			// Codes and times on lines of their own could have slipped by one, so they get a doubt
			const owner: { code: string; name: string; paired?: boolean } = waiting ?? above!;
			const paired: boolean = waiting !== null || above!.paired;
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
	if (result.meetings.length || result.leftovers.length) result.layout = 'list';
	return result;
}
