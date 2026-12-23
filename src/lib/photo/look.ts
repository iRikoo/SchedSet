import { distance } from '../reading/tidy.ts';
import type { Column } from '../reading/columns.ts';
import { readDays } from '../reading/days.ts';
import { cutOut, doubled, EDGE, pieceOf, type Cleaned, type Gray } from './pixels.ts';
import { blocksOf, isTimeLabel, weakBlocks, weakTimes } from './week.ts';
import {
	dayIn,
	isWrapped,
	median,
	mergeWords,
	mid,
	partDigits,
	repair,
	SURE,
	tall,
	weakCells,
	type Word
} from './words.ts';

/** `block` is a page of writing, `loose` finds every word by itself, and `line` is a single line */
export type Mode = 'block' | 'loose' | 'line';
export type Recognize = (picture: Gray, mode: Mode) => Promise<Word[]>;

interface Reading {
	text: string;
	/** Of its least certain word */
	confidence: number;
}

const readingOf = (words: readonly Word[]): Reading => ({
	text: words
		.flatMap(({ text }) => text.split(/\s+/).map(repair))
		.filter((text) => /[\p{L}\p{N}-]/u.test(text))
		.join(' '),
	confidence: Math.min(100, ...words.map(({ confidence }) => confidence))
});

/** Whether a text looks like what its column holds */
function suits(holds: Column, text: string): boolean {
	if (!text) return false;
	if (holds === 'days') return readDays(text) !== null;
	if (holds === 'code') return /^[A-Z][A-Za-z]+(?:[ -][A-Z]+)?[ -]?\d/.test(text);
	if (holds === 'time') return /^\d{1,2}[:.]?\d{2}\D+\d{1,2}[:.]?\d{2}\D*$/.test(text);
	if (holds === 'start' || holds === 'end') return /^\d{1,2}[:.]?\d{2} ?(?:[ap]m?)?$/i.test(text);
	return true;
}

/** A small w and Ss are what a lone W and S are often taken for */
const asDayCode = ({ text, confidence }: Reading): Reading => ({
	text: text.length > 3 ? text : text.toUpperCase().replace(/^([SWMTF])\1$/, '$1'),
	confidence
});

const plain = (text: string) => text.replace(/[\s:.]/g, '');

/**
 * Decides between the first reading of a cell and two closer looks at it. It only counts as clear when
 * all of them agree and one was sure. Thin letters are easier to part, but a thin 3 may look like a 2.
 */
export function settle(holds: Column, seen: Reading, closer: readonly Reading[]): Reading {
	const [first, ...looks] = holds === 'days' ? [seen, ...closer].map(asDayCode) : [seen, ...closer];
	if (!first) return seen;
	const all = [first, ...looks].filter(({ text }) => text);
	const votes = (one: Reading) => all.filter(({ text }) => plain(text) === plain(one.text)).length;
	const [best] = [...all].sort(
		(a, b) =>
			Number(suits(holds, b.text)) - Number(suits(holds, a.text)) ||
			votes(b) - votes(a) ||
			// "IT 10" over "IT10", and 7:00 over 700
			b.text.length - a.text.length ||
			b.confidence - a.confidence
	);
	if (!best) return first;
	const agreed =
		looks.length > 1 &&
		looks.every(({ text }) => text) &&
		votes(best) === all.length &&
		looks.some(({ confidence }) => confidence >= SURE) &&
		suits(holds, best.text);
	return { text: best.text, confidence: agreed ? SURE : Math.min(best.confidence, SURE - 1) };
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The day a word stands for, though a letter or two may be wrong: "Tuesoay". Then it is asked about. */
export function asDay(word: Word): Word[] {
	const text = word.text.replace(/[^\p{L}]/gu, '').toLowerCase();
	const [best, next] = DAYS.map((day) => ({ day, off: distance(text, day.toLowerCase()) })).sort(
		(a, b) => a.off - b.off
	);
	if (text.length < 5 || text === 'today' || best!.off > 2 || best!.off === next!.off) return [];
	const confidence = best!.off ? Math.min(word.confidence, SURE - 1) : word.confidence;
	return [{ ...word, text: best!.day, confidence }];
}

/** Adds the days of a week that are white on a color, beside others on the same line that are not */
export function withPaleDays(words: readonly Word[], pale: readonly Word[]): Word[] {
	const days = words.filter(({ text }) => dayIn(text));
	const height = median(days.map(tall));
	const level = median(days.map(mid));
	const more = pale.filter(
		(word) =>
			dayIn(word.text) &&
			word.confidence > 40 &&
			Math.abs(mid(word) - level) < height &&
			!days.some((day) => day.x0 < word.x1 && word.x0 < day.x1)
	);
	const under = (word: Word) =>
		more.some((o) => o.x0 < word.x1 && word.x0 < o.x1 && o.y0 < word.y1 && word.y0 < o.y1);
	return [...words.filter((word) => !under(word)), ...more];
}

/** Whether only some days of a week were seen: they stand on one line above all times */
function missesDays(words: readonly Word[]): boolean {
	const days = words.filter(({ text }) => dayIn(text));
	const names = new Set(days.map(({ text }) => dayIn(text)!.slice(0, 3).toUpperCase()));
	if (names.size < 1 || names.size > 4 || names.size !== days.length) return false;
	const height = median(days.map(tall));
	const level = days.map(mid);
	const times = words.filter(({ text }) => /^\d{1,2}[:.]\d{2}/.test(text)).map(mid);
	return (
		Math.max(...level) - Math.min(...level) < height && Math.max(...level) < Math.min(...times)
	);
}

/** Whether a second reading of a block shows as much as the first, and its worst word is surer */
export function isClearer(seen: readonly Word[], before: readonly Word[]): boolean {
	const written = (words: readonly Word[]) =>
		words.filter(({ text }) => /[\p{L}\p{N}]/u.test(text));
	const letters = (words: readonly Word[]) =>
		words.flatMap(({ text }) => text.match(/[\p{L}\p{N}]/gu) ?? []).length;
	const worst = (words: readonly Word[]) =>
		Math.min(100, ...written(words).map(({ confidence }) => confidence));
	const [now, then] = [letters(seen), letters(before)];
	// Far more than before: the first look missed most of it
	return now > then * 2 || (now >= then * 0.8 && worst(seen) > worst(before));
}

/** How a closer look stretches the writing, and how much thinner it makes it */
const LOOKS = [
	[1.6, 2.5],
	[1.3, 1]
] as const;

/** More cells than this would take too long */
const MOST = 60;

/** Finds the words in a cleaned picture, and looks again at cells that were hard to read */
export async function findWords(picture: Cleaned, recognize: Recognize): Promise<Word[]> {
	let words = await recognize(picture, 'block');
	// Cells with several lines of writing get mixed up, unless every word is looked for by itself
	if (isWrapped(words, picture.across)) {
		words = mergeWords(await recognize(picture, 'loose'), words);
	}
	const text = words.map((word) => word.text);
	const timed = text.filter((word) => /^\d{1,2}[:.]\d{2}/.test(word)).length > 3;
	if (timed && !text.some((word) => dayIn(word))) {
		// The days may be white on a color
		const days = (await recognize(picture.light, 'loose'))
			.flatMap(asDay)
			.sort((one, two) => two.confidence - one.confidence)
			.reduce<Word[]>((kept, day) => mergeWords(kept, [day], -1), []);
		const under = (word: Word) =>
			days.some((o) => o.x0 < word.x1 && word.x0 < o.x1 && o.y0 < word.y1 && word.y0 < o.y1);
		words = [...words.filter((word) => !under(word)), ...days];
	}
	if (timed && missesDays(words)) {
		words = withPaleDays(words, await recognize(picture.light, 'loose'));
	}
	// Before anything is judged by how sure it is: a lost space can look very sure
	words = partDigits(picture, words);
	for (const { words: seen, box } of weakTimes(words, picture).slice(0, MOST)) {
		const looks: Reading[] = [];
		for (const [stretch, bend] of LOOKS) {
			const cell = cutOut(picture, box, stretch, bend);
			if (cell) looks.push(readingOf(await recognize(cell, 'line')));
		}
		const { text, confidence } = settle('time', readingOf(seen), looks);
		if (!isTimeLabel(text)) continue;
		const { x0, x1 } = box;
		const [y0, y1] = seen.length
			? [Math.min(...seen.map((word) => word.y0)), Math.max(...seen.map((word) => word.y1))]
			: [(box.y0 + box.y1) / 2 - 12, (box.y0 + box.y1) / 2 + 12];
		words = [...words.filter((word) => !seen.includes(word)), { text, confidence, x0, y0, x1, y1 }];
	}
	const ruled = blocksOf(words, picture);
	const blocks = (ruled ?? weakBlocks(words, picture)).slice(0, 2 * MOST);
	const small = median(words.map(tall)) < 26;
	const size = small ? 2 : 1;
	for (const { x0, y0, x1, y1 } of blocks) {
		// The writing of two days is not on one line, so each class is read by itself
		const box = { x0: x0 + 5, y0: y0 + 4, x1: x1 - 5, y1: y1 - 2 };
		const piece = pieceOf(picture, box);
		if (!piece) continue;
		const seen = await recognize(small ? doubled(piece) : piece, 'block');
		const [left, top] = [Math.round(box.x0) - EDGE, Math.round(box.y0) - EDGE];
		const inside = (word: Word) => {
			const [x, y] = [(word.x0 + word.x1) / 2, (word.y0 + word.y1) / 2];
			return x0 < x && x < x1 && y0 < y && y < y1;
		};
		// Back to where they stand on the page
		const placed = partDigits(
			picture,
			seen.map((word) => ({
				...word,
				x0: word.x0 / size + left,
				x1: word.x1 / size + left,
				y0: word.y0 / size + top,
				y1: word.y1 / size + top
			})),
			words
		);
		if (!seen.length || (!ruled && !isClearer(placed, words.filter(inside)))) continue;
		words = [...words.filter((word) => !inside(word)), ...placed];
	}
	if (blocks.length) return words;
	for (const { holds, words: seen, box } of weakCells(words, picture).slice(0, MOST)) {
		const looks: Reading[] = [];
		for (const [stretch, bend] of [
			...LOOKS,
			// A day of one letter is easily overlooked
			...(seen.length ? [] : [[1, 1] as const])
		] as const) {
			const cell = cutOut(picture, box, stretch, bend);
			if (cell) looks.push(readingOf(await recognize(cell, 'line')));
		}
		const { text, confidence } = settle(holds, readingOf(seen), looks);
		if (!text) continue;
		const { x0, y0, x1, y1 } = box;
		const inside = (word: Word) => {
			const [x, y] = [(word.x0 + word.x1) / 2, (word.y0 + word.y1) / 2];
			return x0 <= x && x <= x1 && y0 <= y && y <= y1;
		};
		const parts = text.split(' ');
		const step = (x1 - x0) / parts.length;
		words = [
			...words.filter((word) => !inside(word)),
			...parts.map((part, i) => ({
				text: part,
				confidence,
				x0: x0 + i * step + 1,
				x1: x0 + (i + 1) * step - 1,
				y0: seen.length ? Math.min(...seen.map((word) => word.y0)) : y0,
				y1: seen.length ? Math.max(...seen.map((word) => word.y1)) : y1
			}))
		];
	}
	return words;
}
