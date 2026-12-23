import { subjectKey } from '../schedule/keys.ts';
import { DAY_SHORT, formatTime } from '../schedule/format.ts';
import type { Day, Meeting } from '../schedule/types.ts';
import { boxLines, padding, timeForms, type Sizes } from './fit.ts';
import { arrange } from './overlap.ts';
import { ASCENT, DESCENT, ellipsize } from './text.ts';
import type { Box, LayoutResult, Measure, Rect, Target, TextLine, Weight } from './types.ts';

/** Sizes in design units. A wallpaper is 1080 units wide, an A4 page 3508. */
const DESIGN = {
	wallpaper: {
		width: 1080,
		margin: 30,
		title: 68,
		day: 36,
		hour: 24,
		code: 40,
		codeMin: 19,
		detail: 29,
		detailMin: 23,
		gap: 6,
		chipsPerRow: 3
	},
	a4: {
		width: 3508,
		margin: 120,
		title: 120,
		day: 60,
		hour: 38,
		code: 74,
		codeMin: 30,
		detail: 45,
		detailMin: 34,
		gap: 12,
		chipsPerRow: 5
	}
};
type Design = (typeof DESIGN)['wallpaper'];

type Timed = Meeting & { days: Day[]; start: number; end: number };

const isTimed = (m: Meeting): m is Timed =>
	!m.noSetTime && !!m.days && m.start !== null && m.end !== null && m.end > m.start;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Whole hours around the classes, at least 6 of them, never past midnight */
function hourRange(classes: readonly Timed[]): [from: number, to: number] {
	if (!classes.length) return [7, 17];
	let from = Math.floor(Math.min(...classes.map((m) => m.start)) / 60);
	let to = Math.ceil(Math.max(...classes.map((m) => m.end)) / 60);
	to = Math.min(24, Math.max(to, from + 6));
	from = Math.max(0, Math.min(from, to - 6));
	return [from, to];
}

function sizesFor(width: number, design: Design, unit: number): Sizes {
	// Padding inside a box grows with the text, which is larger on paper
	const pad = unit * (design.detail / DESIGN.wallpaper.detail);
	// The room left for text in a box this wide
	const inner = width - 20 * pad;
	return {
		unit: pad,
		code: clamp(inner / 3.3, design.codeMin * unit, design.code * unit),
		codeMin: design.codeMin * unit,
		detail: clamp(inner / 5.2, design.detailMin * unit, design.detail * unit),
		detailMin: design.detailMin * unit,
		ampm: true
	};
}

/**
 * One size for the codes and one for the times of all the classes that fill their column. Text in many
 * sizes looks restless, so the longest one sets the size. It only goes down so far: past that, the
 * long ones shrink alone.
 */
function shareSizes(
	classes: readonly Timed[],
	column: { width: number; height: number },
	sizes: Sizes,
	measure: Measure
): Sizes {
	const pad = padding(column, sizes.unit);
	const width = column.width - pad.left - pad.right;
	/** The largest size, up to `most`, at which every text fits on one line */
	const shared = (texts: string[], weight: Weight, least: number, most: number) => {
		const widest = Math.max(0, ...texts.map((text) => measure(text, most, weight)));
		return widest > width ? Math.max(least, (most * width * 0.995) / widest) : most;
	};
	const codes = classes.map((m) => m.code || 'No code');
	const times = (ampm: boolean) =>
		classes.map((m) => timeForms(m.start, m.end, { ...sizes, ampm })[0]!.lines[0]!);
	return {
		...sizes,
		code: shared(codes, 700, Math.max(sizes.codeMin, sizes.code * 0.82), sizes.code),
		detail: shared(times(false), 500, sizes.detailMin, sizes.detail),
		ampm: times(true).every((time) => measure(time, sizes.detail, 500) <= width)
	};
}

const slotOf = (m: Meeting, colors: Readonly<Record<string, number>>) =>
	colors[subjectKey(m.code)] ?? 0;

/** Classes with no set time, as a few rows of small boxes. Positions count from the strip's top. */
function strip(
	list: readonly Meeting[],
	colors: Readonly<Record<string, number>>,
	area: { x: number; width: number; most: number },
	design: Design,
	unit: number,
	measure: Measure
) {
	const size = design.day * 0.8 * unit;
	const head = size * 1.7;
	const gap = design.gap * unit;
	const natural = (design.code + design.detail * 1.18 + 20) * unit;

	let perRow = design.chipsPerRow;
	while (perRow < 8 && Math.ceil(list.length / perRow) * (natural + gap) > area.most - head) {
		perRow++;
	}
	const rows = Math.ceil(list.length / perRow);
	const rowHeight = Math.min(natural, (area.most - head) / rows - gap);
	const width = (area.width - gap * (perRow - 1)) / perRow;
	const sizes = sizesFor(width, design, unit);
	sizes.code = Math.min(sizes.code, design.code * 0.85 * unit);

	return {
		height: head + rows * (rowHeight + gap) - gap,
		place(top: number): NonNullable<LayoutResult['noSetTime']> {
			const heading: TextLine = {
				text: 'No set time',
				x: area.x,
				y: top + size,
				size,
				weight: 700,
				anchor: 'start'
			};
			const boxes = list.map((m, i): Box => {
				const rect = {
					x: area.x + (i % perRow) * (width + gap),
					y: top + head + Math.floor(i / perRow) * (rowHeight + gap),
					width,
					height: rowHeight
				};
				// One line under the code: the name, or else the room
				const shown = { ...m, type: undefined, room: m.name ? undefined : m.room };
				return {
					...rect,
					meetingId: m.id,
					day: null,
					colorSlot: slotOf(m, colors),
					...boxLines(shown, rect, sizes, measure, null)
				};
			});
			return { heading, boxes };
		}
	};
}

export function layout(
	meetings: readonly Meeting[],
	colors: Readonly<Record<string, number>>,
	target: Target,
	measure: Measure,
	label: string
): LayoutResult {
	const design: Design = DESIGN[target.kind];
	const unit = target.width / design.width;
	const margin = design.margin * unit;
	const top = target.clearTop + margin;
	const bottom = target.height - target.clearBottom - margin;
	const inside = target.width - margin * 2;

	const classes = meetings.filter(isTimed);
	const untimed = meetings.filter((m) => m.noSetTime);
	const used = new Set(classes.flatMap((m) => m.days));
	const shownDays = ([0, 1, 2, 3, 4, 5, 6] as Day[]).filter((day) => day < 5 || used.has(day));
	const [from, to] = hourRange(classes);

	let y = top;
	let title: TextLine | null = null;
	if (label.trim()) {
		const size = design.title * unit;
		title = {
			text: ellipsize(label.trim(), inside, size, 700, measure),
			x: margin,
			y: y + size * ASCENT,
			size,
			weight: 700,
			anchor: 'start'
		};
		y += size * 1.5;
	}

	const hourSize = design.hour * unit;
	const daySize = design.day * unit;
	const gutter = measure('12 PM', hourSize, 500) + 10 * unit;
	const gridX = margin + gutter;
	const gridWidth = target.width - margin - gridX;

	const later = untimed.length
		? strip(
				untimed,
				colors,
				{ x: gridX, width: gridWidth, most: (bottom - top) * 0.36 },
				design,
				unit,
				measure
			)
		: null;
	const stripTop = later ? bottom - later.height : bottom;

	const gridTop = y + daySize * 1.6;
	// The last hour label hangs a little below the last line
	const gridBottom = later
		? stripTop - hourSize * 1.8
		: bottom - hourSize * (0.35 + DESCENT) - unit;
	const grid: Rect = { x: gridX, y: gridTop, width: gridWidth, height: gridBottom - gridTop };
	const perMinute = grid.height / ((to - from) * 60);
	const column = grid.width / shownDays.length;

	const gap = design.gap * unit;
	const whole = { width: column - gap, height: grid.height };
	const arranged = shownDays.map((day) => arrange(classes.filter((m) => m.days.includes(day))));
	const sizes = shareSizes(
		arranged.flat().filter((m) => m.wide === m.lanes),
		whole,
		sizesFor(whole.width, design, unit),
		measure
	);
	const indent = padding(whole, sizes.unit).left;
	const days = shownDays.map((day, i) => ({
		day,
		rect: { x: grid.x + i * column, y: grid.y, width: column, height: grid.height },
		label: {
			text: DAY_SHORT[day],
			x: grid.x + i * column + gap / 2 + indent,
			y: gridTop - daySize * 0.6,
			size: daySize,
			weight: 700 as const,
			anchor: 'start' as const
		}
	}));

	const hours = Array.from({ length: to - from + 1 }, (_, i) => {
		const at = grid.y + i * 60 * perMinute;
		return {
			y: at,
			label: {
				text: formatTime((from + i) * 60).replace(':00', ''),
				x: gridX - 10 * unit,
				y: at + hourSize * 0.35,
				size: hourSize,
				weight: 500 as const,
				anchor: 'end' as const
			}
		};
	});

	const boxes: Box[] = days.flatMap(({ day, rect }, i) =>
		arranged[i]!.map((m): Box => {
			const lane = (rect.width - gap) / m.lanes;
			const between = m.lane + m.wide < m.lanes ? Math.min(gap / 2, lane * 0.1) : 0;
			const box = {
				x: rect.x + gap / 2 + m.lane * lane,
				y: grid.y + (m.start - from * 60) * perMinute,
				width: m.wide * lane - between,
				height: (m.end - m.start) * perMinute
			};
			return {
				...box,
				meetingId: m.id,
				day,
				colorSlot: slotOf(m, colors),
				...boxLines(m, box, sizes, measure, m)
			};
		})
	);

	return {
		width: target.width,
		height: target.height,
		title,
		grid,
		days,
		hours,
		boxes,
		noSetTime: later ? later.place(stripTop) : null
	};
}
