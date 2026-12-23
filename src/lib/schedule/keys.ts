import { LIMITS } from './schema.ts';
import type { Meeting } from './types.ts';

/** One spelling per subject, for looking up its color: "IT 301", "it301" and "IT-301" are the same. */
export function subjectKey(code: string): string {
	return code
		.normalize('NFKC')
		.replace(/[\s-]+/g, '')
		.toUpperCase()
		.slice(0, LIMITS.code);
}

/**
 * Says whether two lists hold the same classes. Ids, doubts and order don't count, so moving or
 * re-reading a class doesn't undo the student's confirmation, but any change to a class does.
 */
export function contentKey(meetings: readonly Meeting[]): string {
	return JSON.stringify(
		meetings
			.map((m) =>
				JSON.stringify([
					m.code,
					m.name ?? '',
					m.type ?? '',
					m.days,
					m.start,
					m.end,
					m.room ?? '',
					m.noSetTime ?? false
				])
			)
			.sort()
	);
}
