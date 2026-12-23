import { subjectKey } from './keys.ts';
import { COLOR_SLOTS } from './schema.ts';
import type { Meeting } from './types.ts';

const SLOTS = Array.from({ length: COLOR_SLOTS }, (_, slot) => slot);

/**
 * The color slots after a change to the list. A subject keeps its slot, even while it is deleted, so
 * a color only changes hands once all twelve are taken.
 */
export function assignColors(
	before: Readonly<Record<string, number>>,
	meetings: readonly Meeting[],
	renamed?: { from: string; to: string }
): Record<string, number> {
	const colors = { ...before };
	const listed = new Set(meetings.map((m) => subjectKey(m.code)).filter(Boolean));

	if (renamed) {
		const from = subjectKey(renamed.from);
		const to = subjectKey(renamed.to);
		const slot = colors[from];
		if (slot !== undefined && !listed.has(from) && listed.has(to) && colors[to] === undefined) {
			delete colors[from];
			colors[to] = slot;
		}
	}

	for (const key of listed) {
		if (colors[key] === undefined) colors[key] = freeSlot(colors, listed);
	}
	return colors;
}

/** Drops the entries of gone subjects when their slot is taken over */
function freeSlot(colors: Record<string, number>, listed: ReadonlySet<string>): number {
	const holders = (slot: number) => Object.keys(colors).filter((key) => colors[key] === slot);

	const unheld = SLOTS.find((slot) => holders(slot).length === 0);
	if (unheld !== undefined) return unheld;

	const stale = SLOTS.find((slot) => holders(slot).every((key) => !listed.has(key)));
	if (stale !== undefined) {
		for (const key of holders(stale)) delete colors[key];
		return stale;
	}

	const used = (slot: number) => holders(slot).filter((key) => listed.has(key)).length;
	return SLOTS.reduce((best, slot) => (used(slot) < used(best) ? slot : best));
}
