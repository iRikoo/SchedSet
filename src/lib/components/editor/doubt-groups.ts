import type { FlagKind, Meeting } from '#lib/schedule/types.ts';

/** One question about several classes */
export interface DoubtGroup {
	id: string;
	kind: FlagKind;
	question: string;
	yes: string;
	classes: Meeting[];
}

export const doubtKey = (meeting: Meeting, kind: FlagKind) => `${kind} ${meeting.id}`;

/**
 * One class with a doubt is asked on its own card. From two, one answer can settle them all.
 * `alone` holds the doubts (see doubtKey) the student chose to go through one by one.
 */
export function groupDoubts(meetings: readonly Meeting[], alone: ReadonlySet<string>) {
	const having = (kind: FlagKind) =>
		meetings.filter(
			(m) =>
				!alone.has(doubtKey(m, kind)) &&
				m.flags.some((flag) => flag.kind === kind && !flag.confirmed)
		);
	const noHalf = having('missing-ampm').filter((m) => m.start !== null);
	const morning = noHalf.filter((m) => m.start! < 720);
	const afternoon = noHalf.filter((m) => m.start! >= 720);
	const groups: DoubtGroup[] = [
		{
			id: 'morning',
			kind: 'missing-ampm',
			question: `No AM or PM was written. Do these ${morning.length} classes start in the morning?`,
			yes: 'Yes, morning',
			classes: morning
		},
		{
			id: 'afternoon',
			kind: 'missing-ampm',
			question: `No AM or PM was written. Do these ${afternoon.length} classes start in the afternoon or evening?`,
			yes: 'Yes, all of them',
			classes: afternoon
		},
		{
			id: 'days',
			kind: 'ambiguous-day',
			question: 'These day codes can mean different days. Are the days right?',
			yes: 'All right',
			classes: having('ambiguous-day')
		},
		{
			id: 'pairing',
			kind: 'pairing',
			question:
				'These were put together from separate parts of your schedule. Do the days, times and rooms match?',
			yes: 'All match',
			classes: having('pairing')
		},
		{
			id: 'unclear',
			kind: 'unclear',
			question: 'Parts of these were hard to see. Do they match your photo?',
			yes: 'All match',
			classes: having('unclear')
		}
	];
	return groups.filter(({ classes }) => classes.length > 1);
}
