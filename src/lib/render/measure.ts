import './font.css';
import type { Measure } from './types.ts';

export const FONT_FAMILY = 'Archivo Narrow Variable';

const font = (size: number, weight: number) => `${weight} ${size}px '${FONT_FAMILY}', sans-serif`;

/** Measuring before the font has arrived would give the widths of a different font */
export async function loadScheduleFont(): Promise<void> {
	await Promise.all([400, 700].map((weight) => document.fonts.load(font(32, weight))));
}

export function createMeasure(): Measure {
	const context = document.createElement('canvas').getContext('2d')!;
	return (text, size, weight) => {
		context.font = font(size, weight);
		return context.measureText(text).width;
	};
}
