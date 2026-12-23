/**
 * Takes out characters that can't be seen, some of which turn the text around them backwards. Tabs
 * and line breaks stay. The joiner inside some emoji stays too.
 */
export function stripHidden(text: string): string {
	return text.replace(
		/[\0-\x08\x0e-\x1f\x7f-\x9f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g,
		''
	);
}

/** The way a code, name, room or title is stored: on one line, with nothing hidden in it */
export function cleanText(text: string): string {
	return stripHidden(text.replace(/[\t-\r\u2028\u2029]+/g, ' ')).trim();
}
