import type { StyleName } from '../schedule/types.ts';

export interface StyleColors {
	background: string;
	text: string;
	muted: string;
	line: string;
	slots: { fill: string; text: string; edge: string }[];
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

const COLORFUL: [fill: string, text: string][] = [
	['#d9e9ff', '#0b3a75'],
	['#ffe3c7', '#6e3200'],
	['#d3f0dc', '#0f4d28'],
	['#ffdcec', '#7a164a'],
	['#e9deff', '#42207d'],
	['#fdefb2', '#5c4300'],
	['#c9f0ea', '#064b45'],
	['#ffdbd8', '#7c1a17'],
	['#dfe0fb', '#262c7a'],
	['#e6f2c4', '#3a4d06'],
	['#cfeef8', '#06465c'],
	['#eee0d4', '#573620']
];

const DARK: [fill: string, text: string, edge: string][] = [
	['#132f55', '#d6e8ff', '#5aa2ff'],
	['#4a2a0c', '#ffe2c4', '#ff9d42'],
	['#123d26', '#d2f3de', '#4cc97e'],
	['#4c1834', '#ffdbec', '#f56fb0'],
	['#2f1f55', '#e8ddff', '#a685f5'],
	['#40350a', '#fcecaa', '#e5bd2f'],
	['#0a3d39', '#c8f2ec', '#34c3b4'],
	['#4d1c1b', '#ffdbd8', '#fa6f69'],
	['#22265a', '#e0e2ff', '#8b94fa'],
	['#2c3a0f', '#e5f3bf', '#a3c94a'],
	['#093949', '#ccefff', '#35bde6'],
	['#3b2a1f', '#f3e2d3', '#c4977a']
];

export const STYLES: Record<StyleName, StyleColors> = {
	minimal: {
		background: '#ffffff',
		text: '#1d1d1f',
		muted: '#6e6e73',
		line: '#e8e8ed',
		slots: EDGES.map((edge) => ({ fill: '#f2f2f5', text: '#1d1d1f', edge }))
	},
	colorful: {
		background: '#fdfcfa',
		text: '#1f1d26',
		muted: '#6b6874',
		line: '#ebe8e3',
		slots: COLORFUL.map(([fill, text], i) => ({ fill, text, edge: EDGES[i]! }))
	},
	dark: {
		background: '#0a0a0c',
		text: '#f2f2f5',
		muted: '#98989f',
		line: '#232328',
		slots: DARK.map(([fill, text, edge]) => ({ fill, text, edge }))
	}
};

/** A dark page wastes ink, so it prints light and keeps its colors */
export function printColors(style: StyleName): StyleColors {
	return STYLES[style === 'dark' ? 'colorful' : style];
}
