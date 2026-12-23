import type { Day } from './types.ts';

export const DAY_NAMES = [
	'Monday',
	'Tuesday',
	'Wednesday',
	'Thursday',
	'Friday',
	'Saturday',
	'Sunday'
] as const;
export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

function parts(minutes: number) {
	const inDay = minutes % 1440;
	const hour = Math.floor(inDay / 60);
	return {
		clock: `${hour % 12 || 12}:${String(inDay % 60).padStart(2, '0')}`,
		half: hour < 12 ? 'AM' : 'PM'
	};
}

/** 780 becomes "1:00 PM" */
export function formatTime(minutes: number): string {
	const { clock, half } = parts(minutes);
	return `${clock} ${half}`;
}

/** 780 and 870 become "1:00 – 2:30 PM". AM or PM is written once when both ends share it. */
export function formatRange(start: number, end: number): string {
	const from = parts(start);
	// Midnight at the end of the day is also "AM", but not the same AM as a morning start
	const same = end < 1440 && from.half === parts(end).half;
	return `${same ? from.clock : formatTime(start)} – ${formatTime(end)}`;
}

/** [1, 3] becomes "Tue, Thu" */
export function formatDays(days: readonly Day[]): string {
	return days.map((day) => DAY_SHORT[day]).join(', ');
}

/** Four days or more in a row are easier to take in as "Mon – Fri" */
export function formatSpan(days: readonly Day[]): string {
	const [first, last] = [days[0], days.at(-1)];
	if (first === undefined || last === undefined) return '';
	const inRow = days.every((day, i) => day === first + i);
	return inRow && days.length > 3 ? `${DAY_SHORT[first]} – ${DAY_SHORT[last]}` : formatDays(days);
}
