import { DAY_SHORT, formatTime } from '#lib/schedule/format.ts';
import type { Field, Issue, Meeting } from '#lib/schedule/types.ts';

const FIELD_NAMES: Record<Field, string> = {
	code: 'subject code',
	type: 'type',
	days: 'days',
	start: 'start time',
	end: 'end time',
	room: 'room'
};

/** ['a', 'b', 'c'] becomes "a, b and c" */
function join(words: string[]): string {
	if (words.length < 2) return words.join('');
	return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

function unusual({ start, end }: Meeting): string {
	if (start === null || end === null) return 'Check the time';
	const found: string[] = [];
	if (start < 6 * 60) found.push(`starts before ${formatTime(6 * 60)}`);
	if (end > 22 * 60) found.push(`ends after ${formatTime(22 * 60)}`);
	if (end - start < 30) found.push('is shorter than 30 minutes');
	if (end - start > 6 * 60) found.push('is longer than 6 hours');
	if (found.length === 0) return 'Check the time';
	// The subject "it" is left out, so a single length reads better without "is"
	const text = join(found).replace(/^is /, '');
	return `${text[0]!.toUpperCase()}${text.slice(1)}. Is that right?`;
}

function clash(meeting: Meeting, other: Meeting): string {
	let name = other.code || 'a class with no code';
	// A lecture and a lab share a code, so the code alone would name the class itself
	if (other.code && other.code === meeting.code && other.type) {
		name += other.type === 'lab' ? ' Lab' : ' Lecture';
	}
	const days = (meeting.days ?? []).filter((day) => other.days?.includes(day));
	const on = days.length ? ` on ${days.map((day) => DAY_SHORT[day]).join(', ')}` : '';
	return `Overlaps with ${name}${on}`;
}

/** One warning, as it reads on the card of the class with this id */
export function issueText(issue: Issue, id: string, meetings: readonly Meeting[]): string {
	if (issue.kind === 'unread-lines') return 'Some lines were not read';
	const meeting = meetings.find((m) => m.id === id);
	if (!meeting) return '';

	switch (issue.kind) {
		case 'missing-code':
			return 'Needs a subject code';
		case 'missing-schedule': {
			const missing = [
				meeting.days === null && 'days',
				meeting.start === null && 'a start time',
				meeting.end === null && 'an end time'
			].filter((word) => word !== false);
			return `Needs ${join(missing)}`;
		}
		case 'invalid-range':
			return meeting.start === meeting.end
				? 'Starts and ends at the same time'
				: 'Ends before it starts';
		case 'open-flag': {
			const fields = meeting.flags.filter((f) => !f.confirmed).map((f) => FIELD_NAMES[f.field]);
			return `Check the ${join([...new Set(fields)])}`;
		}
		case 'unusual-time':
			return unusual(meeting);
		case 'clash': {
			const other = meetings.find((m) => m.id !== id && issue.ids.includes(m.id));
			return other ? clash(meeting, other) : '';
		}
	}
}

/** The gentle version of the missing warnings, for a class that is still being typed */
export function stillNeeds(meeting: Meeting): string {
	const missing = [
		!meeting.code && 'code',
		!meeting.noSetTime && meeting.days === null && 'days',
		!meeting.noSetTime && meeting.start === null && 'start time',
		!meeting.noSetTime && meeting.end === null && 'end time'
	].filter((word) => typeof word === 'string');
	return missing.length ? `Still needs: ${missing.join(', ')}` : '';
}
