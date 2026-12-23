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

/** A breath of the same hues, each with a dark ink of its own for the code */
const SOFT: [fill: string, code: string][] = [
	['#e2edfb', '#18519c'],
	['#fcebdd', '#8f3f00'],
	['#e2f1e8', '#186336'],
	['#f9e5ef', '#96245f'],
	['#eee7f9', '#5a34a1'],
	['#f7f0db', '#6a4e00'],
	['#ddf1ef', '#085e57'],
	['#fae5e4', '#9a2623'],
	['#e6e7f7', '#343c9a'],
	['#ebf0e0', '#445c0e'],
	['#ddf0f6', '#065b75'],
	['#f0eae6', '#68462e']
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
		slots: SOFT.map(([fill, code], i) => ({ fill, code, text: '#3a3a40', edge: EDGES[i]! }))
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
