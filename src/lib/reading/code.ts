import { LIMITS } from '../schedule/schema.ts';
import { TYPE } from './row.ts';

/** Words before a number that make it something other than a subject code */
const NOT_CODE =
	/^(?:schedules?|scheds?|page|day\d{0,2}|section|sec|block|year|yr|room|rm|bldg|building|units?|total|sem|semester|term|week|no|number|id|student|slots?|php|tel|date|age|lec|lab|lecture|laboratory|jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec|january|february|march|april|august|september|october|november|december)\b/i;
const CODE =
	/^(?:\d{1,6}[.)]? +)?((?:[A-Za-z]{2,10}|[A-Z])(?:[ -][A-Z]{1,8})?[ -]?\d{1,5}[A-Za-z]{0,3}(?:[-.]\d{1,2})?)(?=[\s,:;(/-]|$)/;
export const SECTION_START = /^BS[A-Z]{1,5}[ -]?[1-6](?!\d)/i;

/** The code at the start of a row, and the text after it */
export function takeCode(text: string): { code: string; rest: string } | null {
	const match = CODE.exec(text.trimStart());
	if (!match || NOT_CODE.test(match[1]!) || SECTION_START.test(match[1]!)) return null;
	// The letter in EEE 118-A is a section
	const rest = text.trimStart().slice(match[0].length);
	return { code: match[1]!, rest: rest.replace(/^-[A-Z0-9]{1,3}(?![\w-])/, '') };
}

/** The words before the first number, type or section. May miss a number that ends the name. */
export function nameFrom(text: string): string {
	const words = text.replace(/^[\s\-:,;.(]+/, '').split(/\s+/);
	const kept: string[] = [];
	for (const word of words) {
		if (/\d/.test(word) || TYPE.test(` ${word} `) || /^sec(tion)?\.?$/i.test(word)) break;
		kept.push(word);
	}
	// A letter on its own at the end is a section
	if (kept.length > 1 && /^[A-Z]$/.test(kept.at(-1)!)) kept.pop();
	const name = kept.join(' ').replace(/[\s\-:,;(]+$/, '');
	// The bracket before it is gone already
	return name.includes('(') ? name : name.replace(/\)$/, '');
}

const SMALL = /^(?:and|at|for|from|in|na|ng|of|on|or|sa|the|to|with|&|\W+)$/i;

/** Something short to call a class that only has a long name. Whole words, as many as fit. */
export function shortName(name: string): string {
	const kept: string[] = [];
	for (const word of name.split(/\s+/)) {
		if ([...kept, word].join(' ').length > LIMITS.code) break;
		kept.push(word);
	}
	while (kept.length > 1 && SMALL.test(kept.at(-1)!)) kept.pop();
	return kept.join(' ').replace(/[\s\-:,;(]+$/, '');
}
