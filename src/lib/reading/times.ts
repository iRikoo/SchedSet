import type { ReadFlag } from '../schedule/types.ts';
import { snippet } from './tidy.ts';
import { PLAIN, type DocContext, type TimeRange } from './types.ts';

const NOON = 12 * 60;
const HALF = 12 * 60;
const MIDNIGHT = 24 * 60;

const SUFFIX = String.raw`(?:\s*(AM|PM|NN|MN|NOON|MIDNIGHT)|([AP]))?(?![A-Za-z])`;
const TIME = String.raw`(?:(\d{1,2}):(\d{2})|(\d{3,4})|(\d{1,2}))${SUFFIX}`;
// Not part of a longer number, of 1:28:53 or of a code like MWF-201
const BEFORE = String.raw`(?<![A-Za-z\d:.]|[A-Za-z\d]-)`;
const AFTER = String.raw`(?![\d:]|\.\d|-\d)`;
const RANGE = new RegExp(
	String.raw`${BEFORE}${TIME}(\s*(?:-+|~|\bto\b)\s*|\s+)${TIME}${AFTER}`,
	'gi'
);
/** Another end right after a range, as in 12 - 9:30am to 11:30am */
const GOES_ON = new RegExp(String.raw`^\s*(?:-+|~|\bto\b)\s*${TIME}${AFTER}`, 'i');
const LONE = new RegExp(String.raw`${BEFORE}${TIME}${AFTER}`, 'gi');

interface Clock {
	hour: number;
	minute: number;
	suffix: 'AM' | 'PM' | 'NN' | 'MN' | null;
	/** How many digits, for a time written as 0730 or 730. Otherwise 0. */
	packed: number;
	colon: boolean;
}

function clockFrom(groups: (string | undefined)[]): Clock | null {
	const [h, m, packed, bare, word, letter] = groups;
	const hour = Number(h ?? packed?.slice(0, -2) ?? bare);
	const minute = Number(m ?? packed?.slice(-2) ?? 0);
	if (hour > 24 || minute > 59 || (hour === 24 && minute > 0)) return null;
	let suffix = (word ?? (letter && `${letter}M`))?.toUpperCase() ?? null;
	if (suffix === 'NOON') suffix = 'NN';
	if (suffix === 'MIDNIGHT') suffix = 'MN';
	return {
		hour,
		minute,
		suffix: suffix as Clock['suffix'],
		packed: packed?.length ?? 0,
		colon: h !== undefined
	};
}

/** Minutes from midnight when the text leaves no doubt, otherwise null */
function certain({ hour, minute, suffix }: Clock): number | null {
	if (hour > 12 || hour === 0) return hour * 60 + minute;
	const half = (hour % 12) * 60 + minute;
	if (suffix === 'AM' || suffix === 'MN') return half;
	if (suffix === 'PM' || suffix === 'NN') return half + HALF;
	return null;
}

/** The first time after the start that this could be */
const firstAfter = (start: number, { hour, minute }: Clock) => {
	const half = (hour % 12) * 60 + minute;
	return [half, half + HALF, half + MIDNIGHT].find((time) => time > start)!;
};

type Resolved = Pick<TimeRange, 'start' | 'end' | 'flags'>;

/** Neither end has AM or PM: mornings from 7 to 11, afternoons from 12 to 6 */
function guess(from: Clock, to: Clock, raw: string): Resolved {
	const half = (from.hour % 12) * 60 + from.minute;
	const start = from.hour >= 7 && from.hour <= 11 ? half : half + HALF;
	const end = firstAfter(start, to);
	const flag: ReadFlag = { kind: 'missing-ampm', field: 'start', raw };
	const shift = start < NOON ? HALF : -HALF;
	const other = { start: start + shift, end: end + shift };
	// Nobody has class at 2 in the morning, so that is not worth offering
	if (other.start >= 5 * 60 && other.end <= MIDNIGHT) flag.options = [other];
	return { start, end, flags: [flag] };
}

function resolve(from: Clock, to: Clock, raw: string, ctx: DocContext): Resolved {
	const written = from.suffix || to.suffix;
	if (from.packed === 4 && !written) {
		const start = from.hour * 60 + from.minute;
		// 0830-100: a digit of the end is missing
		if (to.packed === 3) {
			const flags: ReadFlag[] = [{ kind: 'unread', field: 'end', raw }];
			if (from.hour >= 6) return { start, end: null, flags };
			flags.push({ kind: 'missing-ampm', field: 'start', raw });
			return { start: (start % HALF) + HALF, end: null, flags };
		}
		if (to.packed === 4) {
			const end = to.hour * 60 + to.minute;
			const by24 = from.hour >= 6 && end > start && (!ctx.packed12 || from.hour >= 13);
			if (by24 || from.hour > 12) return { start, end, flags: [] };
			return guess(from, to, raw);
		}
	}

	let start = certain(from);
	let end = certain(to);
	const suspect = (
		field: 'start' | 'end',
		option?: { start?: number; end?: number }
	): ReadFlag => ({
		kind: 'suspect-time',
		field,
		raw,
		...(option && { options: [option] })
	});

	if (start === null && end === null) return guess(from, to, raw);

	if (end !== null && to.hour === 12 && to.suffix === 'AM') {
		const afternoon = start !== null && start >= NOON;
		if (afternoon && to.minute === 0) return { start, end: MIDNIGHT, flags: [] };
		if (!afternoon) {
			// 11:00 AM to 12:00 AM is a common misprint for noon
			const late = start === null ? { start: (from.hour % 12) * 60 + from.minute + HALF } : {};
			const option = to.minute === 0 ? { ...late, end: MIDNIGHT } : undefined;
			start ??= (from.hour % 12) * 60 + from.minute;
			return { start, end: end + NOON, flags: [suspect('end', option)] };
		}
	}
	if (end === 0) end = MIDNIGHT;
	if (from.hour === 12 && from.suffix === 'AM' && end !== null && end >= NOON) {
		return { start: from.minute + NOON, end, flags: [suspect('start', { start: from.minute })] };
	}

	// One end is certain, and a class is always shorter than 12 hours
	if (start === null) {
		const half = (from.hour % 12) * 60 + from.minute;
		start = [half, half + HALF].find((time) => end! - time >= 0 && end! - time < HALF) ?? half;
	}
	end ??= firstAfter(start, to);
	return { start, end: Math.min(end, MIDNIGHT), flags: [] };
}

/**
 * Every time range in the text. Weak ones are included, because only the caller knows whether a day
 * stands beside them. In a time column they always count.
 */
export function findTimes(text: string, ctx: DocContext = PLAIN): TimeRange[] {
	const found: TimeRange[] = [];
	RANGE.lastIndex = 0;
	for (let match = RANGE.exec(text); match; match = RANGE.exec(text)) {
		const from = clockFrom(match.slice(1, 7));
		const to = clockFrom(match.slice(8, 14));
		// Only a space between them: both have to be written out as times
		const joined = match[7]!.trim() !== '';
		const apart = from && to && ((from.colon && to.colon) || (from.suffix && to.suffix));
		// The 12 in "IT 12 - 9:30am to 11:30am" belongs to the subject
		const number = from && !from.colon && !from.suffix && (to?.colon || to?.suffix);
		const next =
			number && GOES_ON.exec(text.slice(match.index + match[0].length, RANGE.lastIndex + 40));
		const subject = next && (next[1] || next[5] || next[6]);
		if (!from || !to || (!joined && !apart) || subject) {
			RANGE.lastIndex = match.index + 1;
			continue;
		}
		const weak = !from.colon && !to.colon && !from.suffix && !to.suffix;
		const range = resolve(from, to, snippet(match[0]), ctx);
		const { start, end } = range;
		if (weak && start !== null && end !== null) {
			// 2025-2026 and most other pairs of numbers fail here
			if (start % 5 || end % 5 || end - start < 30) {
				RANGE.lastIndex = match.index + 1;
				continue;
			}
		}
		found.push({ from: match.index, to: match.index + match[0].length, weak, ...range });
	}
	return found;
}

/** Times that stand alone, such as a start with no end */
export function findLoneTimes(text: string): TimeRange[] {
	return [...text.matchAll(LONE)].flatMap((match) => {
		const clock = clockFrom(match.slice(1, 7));
		if (!clock || (!clock.colon && !clock.suffix)) return [];
		const raw = snippet(match[0]);
		const known = certain(clock);
		const half = (clock.hour % 12) * 60 + clock.minute;
		const flags: ReadFlag[] = [{ kind: 'unread', field: 'end', raw }];
		if (known === null) flags.push({ kind: 'missing-ampm', field: 'start', raw });
		const start = known ?? (clock.hour >= 7 && clock.hour <= 11 ? half : half + HALF);
		return [
			{ from: match.index, to: match.index + match[0].length, weak: false, start, end: null, flags }
		];
	});
}

/** Whether a time such as 0130 shows that this school prints 12-hour times without AM or PM */
export function hasPacked12(text: string): boolean {
	return [...text.matchAll(/(?<![\w:.-])(\d{2})(\d{2})\s*-\s*\d{4}(?![\w:-])/g)].some(
		([, hour, minute]) => Number(hour) < 6 && Number(minute) < 60 && Number(minute) % 5 === 0
	);
}
