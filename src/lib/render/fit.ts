import { formatRange } from '../schedule/format.ts';
import type { Meeting } from '../schedule/types.ts';
import { ASCENT, breakAnywhere, DESCENT, ellipsize, wrap } from './text.ts';
import type { Measure, Rect, TextLine, Weight } from './types.ts';

/** Text sizes for one group of boxes, so that neighbors match */
export interface Sizes {
	/** Pixels per design unit */
	unit: number;
	code: number;
	codeMin: number;
	detail: number;
	detailMin: number;
	/** Whether there is room for AM and PM. The same for every box, so they do not come and go. */
	ampm: boolean;
}

interface Row {
	text: string;
	size: number;
	weight: Weight;
	/** From the top of the text block to the baseline */
	at: number;
}

const CODE_LEADING = 1.02;
const DETAIL_LEADING = 1.2;

/** The space around the text of a box. The day above it starts at the same place. */
export function padding(rect: Pick<Rect, 'width' | 'height'>, unit: number) {
	const y = Math.min(12 * unit, rect.height * 0.08);
	if (rect.width >= 240 * unit)
		return { left: 20 * unit, right: 14 * unit, y: Math.min(16 * unit, y * 1.3) };
	if (rect.width >= 120 * unit) return { left: 12 * unit, right: 8 * unit, y };
	if (rect.width >= 64 * unit) return { left: 8 * unit, right: 3 * unit, y };
	const side = rect.width * 0.06;
	return { left: side, right: side, y };
}

/** The code always fits: wrapped at spaces, then smaller, then broken inside words, then cut short */
function codeLines(
	code: string,
	width: number,
	height: number,
	sizes: Sizes,
	measure: Measure
): { lines: string[]; size: number; height: number; whole: boolean } {
	const tall = (count: number, size: number) => size * (1 + (count - 1) * CODE_LEADING);
	let size = sizes.code;
	for (;;) {
		const { lines, whole } = wrap(code, width, size, 700, measure, 3);
		if (whole && tall(lines.length, size) <= height) {
			return { lines, size, height: tall(lines.length, size), whole };
		}
		if (size <= sizes.codeMin) break;
		size = Math.max(sizes.codeMin, size * 0.95);
	}
	// These boxes are narrow but tall, so there is usually height for more lines
	// Between the letters and the number reads best: CS / 101
	const parts = code.replace(/(\p{L})(?=\d)/gu, '$1 ');
	const breaks = [
		(at: number) => {
			const { lines, whole } = wrap(parts, width, at, 700, measure, 4);
			// Parts sharing a line would show a space the code does not have
			return whole && lines.every((line) => code.includes(line)) ? lines : null;
		},
		(at: number) => breakAnywhere(code, width, at, 700, measure)
	];
	for (const split of breaks) {
		size = Math.min(sizes.code, sizes.codeMin * 1.5);
		for (;;) {
			const lines = split(size);
			if (lines && tall(lines.length, size) <= height) {
				return { lines, size, height: tall(lines.length, size), whole: true };
			}
			if (size <= sizes.codeMin) break;
			size = Math.max(sizes.codeMin, size * 0.95);
		}
	}
	size = Math.min(size, height, width / measure('…', 1, 700));
	const most = Math.max(1, Math.floor((height / size - 1) / CODE_LEADING) + 1);
	let { lines, whole } = wrap(code, width, size, 700, measure, Math.min(3, most));
	// A lone "…" above the rest of the code says less than the start of it
	if (lines.includes('…')) lines = [ellipsize(code, width, size, 700, measure)];
	return { lines, size, height: tall(lines.length, size), whole };
}

/**
 * Ways to write the time, best first. Large letters on one line are worth more than AM and PM, which
 * the hours down the side also show. A second line often costs the room.
 */
export function timeForms(start: number, end: number, sizes: Sizes) {
	const range = formatRange(start, end);
	const [from, to] = range.split(' – ') as [string, string];
	const bare = (time: string) => time.replace(/ [AP]M$/, '');
	const short = `${bare(from)}–${bare(to)}`;
	const { detail, detailMin, ampm } = sizes;
	const whole = (size: number, lines: string[]) => (ampm ? [{ size, lines }] : []);
	return [
		...whole(detail, [range]),
		...whole(detail, [`${from}–${to}`]),
		{ size: detail, lines: [short] },
		...whole(detailMin, [`${from}–${to}`]),
		{ size: detailMin, lines: [short] },
		{ size: detail, lines: [`${from} –`, to] },
		{ size: detailMin, lines: [`${from} –`, to] },
		{ size: detailMin, lines: [`${bare(from)}–`, bare(to)] }
	];
}

function fitTime(
	start: number,
	end: number,
	width: number,
	height: number,
	sizes: Sizes,
	measure: Measure
): { lines: string[]; size: number } | null {
	const fits = timeForms(start, end, sizes).find(
		({ size, lines }) =>
			lines.length * size * DETAIL_LEADING <= height &&
			lines.every((line) => measure(line, size, 500) <= width)
	);
	return fits ?? null;
}

/** A cut-off line this short says nothing, so it is better left out */
const readable = (line: string) => !line.endsWith('…') || line.length > 4;

/**
 * The lines of one box. When space runs out the name goes first, then the type, then the room,
 * then the time. A null `time` leaves the time out for good. `cut` says whether the time was dropped
 * for lack of space, or the code is not whole.
 */
export function boxLines(
	meeting: Meeting,
	rect: Rect,
	sizes: Sizes,
	measure: Measure,
	time: { start: number; end: number } | null
): { lines: TextLine[]; cut: boolean } {
	const pad = padding(rect, sizes.unit);
	const width = rect.width - pad.left - pad.right;
	const height = rect.height - pad.y * 2;
	const label = meeting.code || 'No code';
	const type = meeting.type === 'lab' ? 'Lab' : meeting.type === 'lec' ? 'Lec' : '';

	/** Everything that fits under a code laid out this way, and how much of it matters */
	const fill = (code: ReturnType<typeof codeLines>) => {
		const rows: Row[] = code.lines.map((text, i) => ({
			text,
			size: code.size,
			weight: 700,
			at: code.size * (ASCENT + i * CODE_LEADING)
		}));
		let used = code.height;
		let score = 0;
		let timeShown = false;

		const add = (lines: string[], size: number) => {
			for (const text of lines) {
				const step = size * DETAIL_LEADING;
				rows.push({ text, size, weight: 500, at: used + step - size * DESCENT });
				used += step;
			}
		};
		const room = (size: number) => Math.floor((height - used) / (size * DETAIL_LEADING));

		const addExtras = (size: number) => {
			let typeShown = false;
			if (meeting.room) {
				if (room(size) < 1) return;
				const both = type ? `${meeting.room} · ${type}` : '';
				if (both && measure(both, size, 500) <= width) {
					add([both], size);
					typeShown = true;
				} else {
					const most = Math.min(2, room(size));
					const { lines } = wrap(meeting.room, width, size, 500, measure, most);
					if (!readable(lines[0]!)) return;
					add(lines, size);
				}
				score += 2;
			}
			if (type && !typeShown) {
				if (room(size) < 1 || measure(type, size, 500) > width) return;
				add([type], size);
			}
			if (meeting.name && room(size) >= 1) {
				const most = Math.min(3, room(size));
				const { lines, whole } = wrap(meeting.name, width, size, 500, measure, most);
				// Only the end may be cut off. One cut-off line, or a cut-off word before others, is clutter.
				const start = lines.slice(0, -1);
				if (whole || (start.length && start.every((line) => !line.endsWith('…')))) add(lines, size);
			}
		};

		if (time) {
			const fitted = fitTime(time.start, time.end, width, height - used, sizes, measure);
			if (fitted) {
				score += 4;
				timeShown = true;
				add(fitted.lines, fitted.size);
				addExtras(fitted.size);
			}
		} else {
			addExtras(sizes.detail);
		}
		return { rows, used, score, code, timeShown };
	};

	// A somewhat smaller code is worth it when that is what lets the time or the room show
	let best = fill(codeLines(label, width, height, sizes, measure));
	const least = Math.max(sizes.codeMin, sizes.code * 0.6);
	const line = sizes.detailMin * DETAIL_LEADING;
	const oneLine = (sizes.code * width) / measure(label, sizes.code, 700);
	const smaller: [size: number, height: number][] = [
		// On one line, which frees a whole line of height
		[Math.min(sizes.code, oneLine * 0.995), height],
		// With room left under it for the time, then for the room as well
		[sizes.code, height - line],
		[sizes.code, height - line * 2]
	];
	for (const [size, most] of smaller) {
		if (size < sizes.codeMin || most <= 0) continue;
		const code = codeLines(label, width, most, { ...sizes, code: size }, measure);
		if (!code.whole) continue;
		const next = fill(code);
		// The time is worth a code as small as they get. The room is not.
		const gainsTime = next.timeShown && !best.timeShown;
		if (code.size < least && !gainsTime) continue;
		if (next.score > best.score) best = next;
	}

	// A code on its own in a short box sits in the middle. Otherwise everything starts at the top.
	const { rows, used, code } = best;
	const centered = rows.length === code.lines.length && rect.height < used * 2.5;
	const top = centered ? (rect.height - used) / 2 : pad.y;
	const lines = rows.map(({ text, size, weight, at }) => ({
		text,
		size,
		weight,
		x: rect.x + pad.left,
		y: rect.y + top + at,
		anchor: 'start' as const
	}));
	return { lines, cut: !code.whole || (time !== null && !best.timeShown) };
}
