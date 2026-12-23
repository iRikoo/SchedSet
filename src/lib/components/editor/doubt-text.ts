import { formatDays, formatRange, formatTime } from '#lib/schedule/format.ts';
import type { Meeting, ReadFlag } from '#lib/schedule/types.ts';

type Change = NonNullable<ReadFlag['options']>[number];

export interface Doubt {
	flag: ReadFlag;
	text: string;
	/** The button that keeps things as they are, or null when something has to be filled in */
	keep: string | null;
	options: { label: string; change: Change }[];
}

const NAMES = {
	code: 'subject code',
	type: 'type',
	days: 'days',
	start: 'start time',
	end: 'end time',
	room: 'room'
} as const;

const clock = (minutes: number) => (minutes === 1440 ? 'midnight' : formatTime(minutes));

function optionLabel({ code, days, start, end, room }: Change): string {
	const parts: string[] = [];
	if (code) parts.push(code);
	if (days) parts.push(formatDays(days));
	if (typeof start === 'number' && typeof end === 'number') parts.push(formatRange(start, end));
	else if (typeof start === 'number') parts.push(clock(start));
	else if (typeof end === 'number') parts.push(`Until ${clock(end)}`);
	if (room) parts.push(room);
	return parts.join(', ');
}

function question(flag: ReadFlag, { code, days, start, end, room }: Meeting): string {
	const from = flag.raw ? `“${flag.raw}”` : '';
	switch (flag.kind) {
		case 'missing-ampm': {
			const time =
				start !== null && end !== null
					? formatRange(start, end)
					: start !== null && formatTime(start);
			return `No AM or PM in ${from || 'the time'}. ${time ? `Is ${time} right?` : 'Check the time.'}`;
		}
		case 'ambiguous-day':
			return `${from || 'The day code'} can mean different days.${days ? ` Is ${formatDays(days)} right?` : ''}`;
		case 'suspect-time': {
			const time = flag.field === 'start' ? start : end;
			return `${from || 'The time'} looks like a misprint.${time !== null ? ` Is ${formatTime(time)} right?` : ''}`;
		}
		case 'suspect-code':
			return `Is this ${[code, ...(flag.options ?? []).map(optionLabel)].join(' or ')}? A 5 can look like an S in a photo.`;
		case 'pairing':
			if (flag.field !== 'room') return 'Check that these days and this time go together.';
			return room ? `Is ${room} the right room for this class?` : 'Check the room.';
		case 'unclear':
			return `${from || 'This'} was hard to see. Does this class match your photo?`;
		case 'unread':
			return from
				? `The ${NAMES[flag.field]} could not be read from ${from}.`
				: `No ${NAMES[flag.field]} was found.`;
	}
}

/** What a doubt asks on the card, and the buttons that answer it */
export function doubtOf(flag: ReadFlag, meeting: Meeting): Doubt {
	// A class can do without a room or a type, but not without days or times
	const optional = flag.field === 'room' || flag.field === 'type';
	const empty = !meeting[flag.field];
	let keep: string | null = 'Looks right';
	if (flag.kind === 'unread') keep = optional && empty ? 'Leave it empty' : null;
	if (flag.kind === 'suspect-code') keep = meeting.code;
	return {
		flag,
		text: question(flag, meeting),
		keep,
		options: (flag.options ?? []).map((change) => ({ label: optionLabel(change), change }))
	};
}
