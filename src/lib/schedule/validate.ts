import type { Issue, Meeting } from './types.ts';

const EARLIEST = 6 * 60;
const LATEST = 22 * 60;
const SHORTEST = 30;
const LONGEST = 6 * 60;

type Drawable = Meeting & { days: NonNullable<Meeting['days']>; start: number; end: number };

/** Has a day and a time range, so it can be put on the grid */
export function isDrawable(m: Meeting): m is Drawable {
	return m.days !== null && m.start !== null && m.end !== null && m.end > m.start;
}

function clash(a: Drawable, b: Drawable): boolean {
	return a.start < b.end && b.start < a.end && a.days.some((day) => b.days.includes(day));
}

export function validate(meetings: readonly Meeting[], unreadCount: number): Issue[] {
	const issues: Issue[] = [];
	for (const m of meetings) {
		const add = (kind: Issue['kind'], blocks = true) => issues.push({ kind, ids: [m.id], blocks });
		if (!m.code) add('missing-code');
		if (!m.noSetTime && (m.days === null || m.start === null || m.end === null)) {
			add('missing-schedule');
		}
		if (m.start !== null && m.end !== null) {
			const length = m.end - m.start;
			if (length <= 0) add('invalid-range');
			else if (m.start < EARLIEST || m.end > LATEST || length < SHORTEST || length > LONGEST) {
				add('unusual-time', false);
			}
		}
		if (m.flags.some((flag) => !flag.confirmed)) add('open-flag');
	}

	const drawable = meetings.filter(isDrawable);
	drawable.forEach((a, i) => {
		for (const b of drawable.slice(i + 1)) {
			if (clash(a, b)) issues.push({ kind: 'clash', ids: [a.id, b.id], blocks: false });
		}
	});

	if (unreadCount > 0) issues.push({ kind: 'unread-lines', ids: [], blocks: true });
	return issues;
}
