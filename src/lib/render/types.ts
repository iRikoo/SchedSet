import type { Day } from '../schedule/types.ts';

/** The picture being made. Sizes are pixels of the finished file. */
export interface Target {
	kind: 'wallpaper' | 'a4';
	width: number;
	height: number;
	/** Space kept clear for the lock screen clock and buttons. 0 on A4. */
	clearTop: number;
	clearBottom: number;
}

export type Weight = 400 | 700;

/** Width of a line of text in pixels. Passed in, so the layout can be tested without a browser. */
export type Measure = (text: string, size: number, weight: Weight) => number;

export interface TextLine {
	text: string;
	x: number;
	/** The line the letters stand on */
	y: number;
	size: number;
	weight: Weight;
	anchor: 'start' | 'middle' | 'end';
}

export interface Rect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** One class on one day. A class that meets twice a week has two. */
export interface Box extends Rect {
	meetingId: string;
	/** null in the strip of classes with no set time */
	day: Day | null;
	/** 0 to 11. The style decides the actual color. */
	colorSlot: number;
	lines: TextLine[];
	/** Too small to show the whole code, or the time. The page has to say so. */
	cut: boolean;
}

/** Everything the picture shows. The SVG component draws this and decides nothing itself. */
export interface LayoutResult {
	width: number;
	height: number;
	title: TextLine | null;
	grid: Rect;
	days: { day: Day; rect: Rect; label: TextLine }[];
	hours: { y: number; label: TextLine }[];
	boxes: Box[];
	noSetTime: { heading: TextLine; boxes: Box[] } | null;
}
