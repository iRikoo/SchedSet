import { expect, it } from 'vitest';
import { linesFromText } from '#lib/reading/lines.ts';
import { parseSchedule } from '#lib/reading/parse.ts';
import { doubtKey, groupDoubts } from './doubt-groups.ts';

const read = (text: string) => parseSchedule(linesFromText(text)).meetings;
const ids = (groups: ReturnType<typeof groupDoubts>) =>
	groups.map(({ id, classes }) => `${id}: ${classes.map((m) => m.code).join()}`);

it('asks about mornings and afternoons apart, and only from two classes', () => {
	const list = read('A 1 M 8-9\nA 2 T 9-10\nA 3 W 1-2\nA 4 F 2-3\nA 5 M-W 5-6 PM');
	expect(ids(groupDoubts(list, new Set()))).toEqual(['morning: A 1,A 2', 'afternoon: A 3,A 4']);
});

it('does not ask again about classes that are gone through one by one', () => {
	const list = read('A 1 M 1-2\nA 2 T 2-3\nA 3 W 3-4');
	const alone = new Set(list.map((m) => doubtKey(m, 'missing-ampm')));
	list[0]!.flags = [];
	expect(groupDoubts(list, alone)).toEqual([]);
});
