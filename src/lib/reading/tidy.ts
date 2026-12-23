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
			.replace(/[^\S\n]+/g, ' ')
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
