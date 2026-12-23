import { LIMITS } from '../schedule/schema.ts';
import { stripHidden } from '../schedule/text.ts';
import { isDayCode } from './days.ts';

const CLOCK = String.raw`\d{1,2}:\d{2}(?!:)|\d{1,2}\s?[AP]M\b|\d{1,2}\s?-\s?\d{1,2}(?::\d{2}|\s?[AP]M\b)`;
const GLUED = new RegExp(String.raw`(?<![\w-])([A-Za-z]{1,8})-?(?=${CLOCK})`, 'gi');

/** One spelling for the characters that schools and web pages write in many ways */
export function tidy(text: string): string {
	return (
		stripHidden(text)
			.normalize('NFKC')
			// More invisible characters, and dashes of every length
			.replace(/[\u00ad\u200c\u200d]/g, '')
			.replace(/[\u2010-\u2015\u2212\u2043]/g, '-')
			// The stars of a footnote: IT 11***
			.replace(/\*+/g, '')
			.replace(/[^\S\n]+/g, ' ')
			// 14:30:00 is how a computer writes half past two
			.replace(
				/(?<![\d:])([01]\d|2[0-3]):([0-5]\d):00(?![\d:]| ?[AP]\.?M)/gi,
				(_, hour: string, minute: string) =>
					`${Number(hour) % 12 || 12}:${minute} ${Number(hour) < 12 ? 'AM' : 'PM'}`
			)
			.replace(/\b(\d{1,2}) ?: ?(\d{2})(?!\d)/g, '$1:$2')
			.replace(/(?<=\d ?)([AP])\. ?M\b\.?/gi, '$1M')
			// TTh1:00 becomes TTh 1:00
			.replace(GLUED, (all, letters: string) => (isDayCode(letters) ? `${letters} ` : all))
			.trim()
	);
}

/** The piece of text a doubt came from, short enough to keep */
export function snippet(text: string): string {
	const clean = text.replace(/\s+/g, ' ').trim();
	return clean.length > LIMITS.raw ? `${clean.slice(0, LIMITS.raw - 1)}…` : clean;
}

/** How many letters differ, are missing or are too many */
export function distance(a: string, b: string): number {
	let row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (const [i, letter] of [...a].entries()) {
		const next = [i + 1];
		for (const [j, other] of [...b].entries()) {
			next.push(Math.min(row[j]! + Number(letter !== other), row[j + 1]! + 1, next[j]! + 1));
		}
		row = next;
	}
	return row[b.length]!;
}

const BREAK = /^(?:recess|(?:lunch|snack)?break(?:time)?|lunch(?:time)?|snacks?|vacant|dismissal)$/;

/** Recess and lunch have a time, but are no class. They are often written with wide gaps: L U N C H */
export function isBreak(cells: readonly string[], photo: boolean): boolean {
	const words = cells
		.join(' ')
		.replace(/\d ?[AP]\.?M\b/gi, ' ')
		.split(/[^\p{L}]+/u)
		.filter(Boolean);
	const text = words.join('').toLowerCase();
	if (BREAK.test(text)) return true;
	// Letters that stand alone are hard to read in a photo
	const apart = photo && words.length > 2 && words.every((word) => word.length < 6);
	return apart && ['breaktime', 'lunch', 'recess'].some((word) => distance(text, word) < 2);
}
