import type { StyleName } from '../schedule/types.ts';

export interface StyleColors {
	background: string;
	text: string;
	muted: string;
	line: string;
	slots: {
		fill: string;
		/** The subject code */
		code: string;
		/** Everything under it */
		text: string;
		/** Marks the class's card in the list. Not in the picture. */
		edge: string;
	}[];
}

// Slots go blue, orange, green, pink, violet, yellow, teal, red, indigo, lime, cyan, brown, so
// that the first subjects added are the easiest to tell apart
const EDGES = [
	'#2f7de1',
	'#e8710a',
	'#2e9e5b',
	'#d6478f',
	'#8457d6',
	'#c99700',
	'#0f9b8e',
	'#d9443f',
	'#4d57c8',
	'#72961f',
	'#0b93bd',
	'#96694a'
];

/** The same hues, dark enough to be letters on grey */
const INKS = [
	'#1c5fb8',
	'#a84a00',
	'#1c7440',
	'#b02a70',
	'#6a3dbd',
	'#7d5c00',
	'#0a6f66',
	'#b52d29',
	'#3d47b5',
	'#506c10',
	'#076b8a',
	'#7a5236'
];
// Like highlighters. One dark ink of the same hue on each.
const BRIGHT: [fill: string, text: string][] = [
	['#8fc7ff', '#07284d'],
	['#ffb16b', '#452000'],
	['#86dfa6', '#08351a'],
	['#ffa8d2', '#550c33'],
	['#c6b1ff', '#2c1459'],
	['#ffdc55', '#403000'],
	['#6adecd', '#04352f'],
	['#ff9f96', '#560f0c'],
	['#aeb8ff', '#1a1f57'],
	['#c9e76e', '#293703'],
	['#86dff6', '#043444'],
	['#e0bd9c', '#41250f']
];
const bright = BRIGHT.map(([fill, text], i) => ({ fill, code: text, text, edge: EDGES[i]! }));

export const STYLES: Record<StyleName, StyleColors> = {
	minimal: {
		background: '#ffffff',
		text: '#1d1d1f',
		muted: '#6e6e73',
		line: '#ececf0',
		slots: EDGES.map((edge, i) => ({ fill: '#f1f2f5', code: INKS[i]!, text: '#3a3a40', edge }))
	},
	colorful: {
		background: '#ffffff',
		text: '#1d1d1f',
		muted: '#6e6e73',
		line: '#ececf0',
		slots: bright
	},
	dark: { background: '#000000', text: '#ffffff', muted: '#98989f', line: '#222226', slots: bright }
};

/** A black page wastes ink, so it prints white and keeps its colors */
export function printColors(style: StyleName): StyleColors {
	return STYLES[style === 'dark' ? 'colorful' : style];
}
