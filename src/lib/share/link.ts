import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { z } from 'zod';
import { newId } from '../schedule/id.ts';
import { subjectKey } from '../schedule/keys.ts';
import '../schedule/schema.ts';
import { cleanText } from '../schedule/text.ts';
import type { Day, Meeting, SavedState, ScheduleStore } from '../schedule/types.ts';

/**
 * The link for classmates carries the schedule after the #, which browsers never send to a server:
 *
 *     #s=1.<data>.<check>
 *
 * 1 is the version, <data> is JSON made smaller, and <check> tells whether a chat app cut or changed
 * it. Links live on in group chats, so what version 1 means must never change. Anything new gets a
 * new number.
 */
export type Shared = Pick<SavedState, 'meetings' | 'colors' | 'style' | 'label'>;
type Sharable = Pick<ScheduleStore, keyof Shared>;

export type OpenedLink =
	| { state: 'none' }
	/** newer: made by a later version of this page than the one that is open */
	| { state: 'bad'; reason: 'damaged' | 'newer' }
	| { state: 'ok'; shared: Shared };

const VERSION = 1;
const MOST_CHARACTERS = 8_000;
const MOST_BYTES = 64 * 1024;
/** Part of version 1, so they stay as they are even if the limits in schema.ts ever change */
const V1 = { meetings: 60, code: 20, name: 80, room: 40, label: 40, colors: 12 } as const;
const TYPES = [undefined, 'lec', 'lab'] as const;

const text = (most: number) => z.string().max(most);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const row = z.tuple([
	text(V1.code),
	text(V1.name),
	z.int().min(0).max(2),
	/** Monday is 1, Tuesday 2, Wednesday 4, up to 64 for Sunday. 0 is a class with no set time. */
	z.int().min(0).max(127),
	z.int().min(0).max(1439).nullable(),
	z.int().min(1).max(1440).nullable(),
	text(V1.room),
	z
		.int()
		.min(0)
		.max(V1.colors - 1)
]);
const payload = z.tuple([
	// Title, style, and the first and last day of the term. Nothing uses those yet, and only their
	// shape is checked, so whatever reads them has to expect days that don't exist.
	z.tuple([
		text(V1.label),
		z.enum(['minimal', 'colorful', 'dark']),
		date.nullable(),
		date.nullable()
	]),
	z.array(row).min(1).max(V1.meetings)
]);
type Row = z.infer<typeof row>;

function crc32(bytes: Uint8Array): string {
	let crc = -1;
	for (const byte of bytes) {
		crc ^= byte;
		for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
	}
	return (~crc >>> 0).toString(16).padStart(8, '0');
}

const toBase64Url = (bytes: Uint8Array) =>
	btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replaceAll('=', '');

const fromBase64Url = (data: string) =>
	Uint8Array.from(atob(data.replaceAll('-', '+').replaceAll('_', '/')), (character) =>
		character.charCodeAt(0)
	);

/** The part of the link after the #, or null when the schedule is too long for one */
export function encodeShare({ meetings, colors, style, label }: Sharable): string | null {
	const rows = meetings.map((m): Row => [
		m.code,
		m.name ?? '',
		TYPES.indexOf(m.type),
		(m.days ?? []).reduce<number>((mask, day) => mask | (1 << day), 0),
		m.start,
		m.end,
		m.room ?? '',
		colors[subjectKey(m.code)] ?? 0
	]);
	const json = JSON.stringify([[cleanText(label), style, null, null], rows]);
	const bytes = deflateSync(strToU8(json), { level: 9 });
	const link = `s=${VERSION}.${toBase64Url(bytes)}.${crc32(bytes)}`;
	return link.length > MOST_CHARACTERS ? null : link;
}

/** Has a code, and either all of its schedule or none. Also part of version 1. */
function isWhole({ code, days, start, end }: Meeting): boolean {
	if (!code) return false;
	if (days && start !== null && end !== null) return end > start;
	return !days && start === null && end === null;
}

function meetingFrom([code, name, type, mask, start, end, room]: Row): Meeting {
	const days = ([0, 1, 2, 3, 4, 5, 6] as Day[]).filter((day) => mask & (1 << day));
	const meeting: Meeting = {
		id: newId(),
		code: cleanText(code),
		days: days.length ? days : null,
		start,
		end,
		flags: []
	};
	if (cleanText(name)) meeting.name = cleanText(name);
	if (type) meeting.type = TYPES[type]!;
	if (cleanText(room)) meeting.room = cleanText(room);
	if (!mask && start === null && end === null) meeting.noSetTime = true;
	return meeting;
}

/** Reads the part of an address from the #. A link with anything wrong in it is refused whole. */
export function decodeShare(hash: string): OpenedLink {
	const damaged: OpenedLink = { state: 'bad', reason: 'damaged' };
	if (!hash.startsWith('#s=')) return { state: 'none' };
	if (hash.length > MOST_CHARACTERS + 1) return damaged;

	const version = /^#s=(\d{1,4})\./.exec(hash)?.[1];
	if (version && Number(version) > VERSION) return { state: 'bad', reason: 'newer' };
	// A mark from the message around it may have stuck to its end
	const match = /^#s=1\.([\w-]+)\.([0-9a-f]{8})(?![\w-])/.exec(hash);
	if (!match) return damaged;

	try {
		const bytes = fromBase64Url(match[1]!);
		if (crc32(bytes) !== match[2]) return damaged;
		// It can grow about a thousand times at most, and the link is short, so this can't fill the memory
		const unpacked = inflateSync(bytes);
		if (unpacked.length > MOST_BYTES) return damaged;

		const [[label, style], rows] = payload.parse(JSON.parse(strFromU8(unpacked)));
		const meetings = rows.map(meetingFrom);
		// Only confirmed schedules are shared, so one with something missing was not made here
		if (!meetings.every(isWhole)) return damaged;

		const colors: Record<string, number> = {};
		rows.forEach((item, i) => (colors[subjectKey(meetings[i]!.code)] ??= item[7]));
		return { state: 'ok', shared: { meetings, colors, style, label: cleanText(label) } };
	} catch {
		return damaged;
	}
}
