import type { Measure, Weight } from './types.ts';

/** How far above and below the baseline a line reaches, as shares of its size */
export const ASCENT = 0.8;
export const DESCENT = 0.2;

export function ellipsize(
	text: string,
	width: number,
	size: number,
	weight: Weight,
	measure: Measure
): string {
	if (measure(text, size, weight) <= width) return text;
	const chars = Array.from(text);
	while (chars.length) {
		chars.pop();
		const cut = `${chars.join('').trimEnd()}…`;
		if (measure(cut, size, weight) <= width) return cut;
	}
	return '…';
}

/** Breaks anywhere, for a code whose words are wider than the line. null when one letter is too wide. */
export function breakAnywhere(
	text: string,
	width: number,
	size: number,
	weight: Weight,
	measure: Measure
): string[] | null {
	const lines: string[] = [];
	let line = '';
	for (const char of Array.from(text.trim())) {
		if (measure(line + char, size, weight) <= width) {
			line += char;
			continue;
		}
		if (line.trim()) lines.push(line.trim());
		line = char.trim();
		if (measure(line, size, weight) > width) return null;
	}
	if (line.trim()) lines.push(line.trim());
	return lines;
}

/**
 * Breaks at spaces into at most `most` lines. The last line is cut with an ellipsis when the text
 * does not all fit, and so is any single word wider than the line.
 */
export function wrap(
	text: string,
	width: number,
	size: number,
	weight: Weight,
	measure: Measure,
	most: number
): { lines: string[]; whole: boolean } {
	const words = text.split(/\s+/).filter(Boolean);
	const lines: string[] = [];
	let whole = true;
	let at = 0;
	while (at < words.length && lines.length < most) {
		let line = words[at++]!;
		while (at < words.length && measure(`${line} ${words[at]}`, size, weight) <= width) {
			line += ` ${words[at++]}`;
		}
		if (lines.length === most - 1 && at < words.length) {
			line = [line, ...words.slice(at)].join(' ');
			at = words.length;
		}
		const fitted = ellipsize(line, width, size, weight, measure);
		if (fitted !== line) whole = false;
		lines.push(fitted);
	}
	return { lines, whole: whole && at === words.length };
}
