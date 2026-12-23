import { describe, expect, it } from 'vitest';
import { twelveSubjects } from './fixtures.ts';
import { PREVIOUS_KEY, STORAGE_KEY, type DeviceStorage } from './storage.ts';
import { createScheduleStore } from './store.svelte.ts';
import type { Meeting, ReadFlag, SavedState, ScheduleStore, UnreadLine } from './types.ts';

function fakeStorage() {
	const data = new Map<string, string>();
	return {
		data,
		failing: false,
		writes: 0,
		getItem: (key: string) => data.get(key) ?? null,
		setItem(key: string, value: string) {
			if (this.failing) throw new Error('QuotaExceededError');
			this.writes++;
			data.set(key, value);
		},
		removeItem(key: string) {
			if (this.failing) throw new Error('SecurityError');
			data.delete(key);
		}
	};
}
const saved = (storage: ReturnType<typeof fakeStorage>): SavedState =>
	JSON.parse(storage.data.get(STORAGE_KEY)!);

const make = (change: Partial<Meeting> = {}): Meeting => ({
	id: 'a',
	code: 'IT 301',
	days: [0],
	start: 480,
	end: 570,
	flags: [],
	...change
});

function withClass(change: Partial<Meeting> = {}) {
	const storage = fakeStorage();
	const store = createScheduleStore(storage);
	store.replaceAll([make(change)], []);
	return { store, storage };
}
const first = (store: ScheduleStore) => store.meetings[0]!;
/** Unread lines, each with a time but no code */
const lines = (n: number): UnreadLine[] =>
	Array.from({ length: n }, (_, i) => ({
		text: `line ${i}`,
		reason: 'time-no-code',
		drafts: [{ code: '', days: [0], start: 480, end: 540, flags: [] }]
	}));
const flagged = (...flags: ReadFlag[]) => withClass({ flags }).store;
const left = (store: ScheduleStore) => first(store).flags.map((f) => `${f.kind}/${f.field}`);

function undoSteps(store: ScheduleStore) {
	let steps = 0;
	while (store.canUndo && steps < 100) {
		store.undo();
		steps++;
	}
	return steps;
}

describe('a new store', () => {
	it('starts empty', () => {
		const store = createScheduleStore(fakeStorage());
		expect(store.meetings).toEqual([]);
		expect(store.colors).toEqual({});
		expect(store.style).toBe('minimal');
		expect(store.label).toBe('');
		expect(store.unreadCount).toBe(0);
		expect(store.issues).toEqual([]);
		expect(store.canConfirm).toBe(false);
		expect(store.confirmed).toBe(false);
		expect(store.canUndo).toBe(false);
		expect(store.savedOnDevice).toBe(true);
	});

	it('loads what a first store saved', () => {
		const storage = fakeStorage();
		const one = createScheduleStore(storage);
		one.replaceAll(twelveSubjects, lines(2));
		one.setStyle('dark');
		one.setLabel('BSIT 3A');
		const two = createScheduleStore(storage);
		expect(two.meetings).toEqual(twelveSubjects);
		expect(two.colors).toEqual(one.colors);
		expect(two.style).toBe('dark');
		expect(two.label).toBe('BSIT 3A');
		expect(two.unreadCount).toBe(2);
		expect(two.canUndo).toBe(false);
	});

	it.each([
		['broken JSON', '{"version":'],
		['a wrong version', '{"version":2,"meetings":[]}']
	])('works from empty after %s', (_, raw) => {
		const storage = fakeStorage();
		storage.data.set(STORAGE_KEY, raw);
		const store = createScheduleStore(storage);
		expect(store.meetings).toEqual([]);
		store.add();
		expect(saved(storage).meetings).toHaveLength(1);
	});

	it('works from empty with storage that throws', () => {
		const broken = () => {
			throw new Error('SecurityError');
		};
		const store = createScheduleStore({ getItem: broken, setItem: broken, removeItem: broken });
		expect(store.savedOnDevice).toBe(false);
		store.add();
		store.clear();
		store.undo();
		expect(store.meetings).toHaveLength(1);
		expect(store.savedOnDevice).toBe(false);
	});

	it('works with no storage at all', () => {
		const store = createScheduleStore(null as DeviceStorage | null);
		store.add();
		store.clear();
		expect(store.meetings).toEqual([]);
		expect(store.savedOnDevice).toBe(false);
	});
});

describe('add and remove', () => {
	it('adds an empty class and returns its id', () => {
		const store = createScheduleStore(null);
		const id = store.add();
		expect(store.meetings).toEqual([
			{ id, code: '', days: null, start: null, end: null, flags: [] }
		]);
	});

	it('does nothing at 60 classes', () => {
		const store = createScheduleStore(null);
		for (let i = 0; i < 60; i++) store.add();
		const list = store.meetings;
		expect(store.add()).toBe('');
		expect(store.meetings).toBe(list);
	});

	it('removes a class, and keeps its color slot', () => {
		const { store } = withClass();
		store.remove('a');
		expect(store.meetings).toEqual([]);
		expect(store.colors).toEqual({ IT301: 0 });
	});

	it('does nothing for an unknown id', () => {
		const store = createScheduleStore(null);
		store.remove('nope');
		store.update('nope', { code: 'X' });
		store.answerFlags(['nope'], 'unread');
		expect(store.canUndo).toBe(false);
	});
});

describe('update', () => {
	it('trims text and drops an empty name or room', () => {
		const { store } = withClass({ name: 'Old', room: 'R1' });
		store.update('a', { code: '  GE 5 ', name: '  ', room: '' });
		expect(first(store).code).toBe('GE 5');
		expect(first(store)).not.toHaveProperty('name');
		expect(first(store)).not.toHaveProperty('room');
	});

	it('drops the type when it is not set', () => {
		const { store } = withClass({ type: 'lab' });
		store.update('a', { type: undefined });
		expect(first(store)).not.toHaveProperty('type');
	});

	it('sorts days, removes repeats and turns none into null', () => {
		const { store } = withClass();
		store.update('a', { days: [3, 1, 3] });
		expect(first(store).days).toEqual([1, 3]);
		store.update('a', { days: [] });
		expect(first(store).days).toBeNull();
	});

	it('empties days and times for no set time, and drops it when one is given', () => {
		const { store } = withClass();
		store.update('a', { noSetTime: true });
		expect(first(store)).toMatchObject({ noSetTime: true, days: null, start: null, end: null });
		store.update('a', { start: 600 });
		expect(first(store)).not.toHaveProperty('noSetTime');
		expect(first(store).start).toBe(600);
		store.update('a', { noSetTime: true });
		store.update('a', { noSetTime: undefined });
		expect(first(store)).not.toHaveProperty('noSetTime');
	});

	it.each([
		['a code that is too long', { code: 'x'.repeat(21) }],
		['a time out of range', { start: 1440 }],
		['the same code with spaces', { code: ' IT 301 ' }],
		['the same days', { days: [0 as const] }],
		['nothing', {}]
	])('does nothing for %s', (_, change) => {
		const storage = fakeStorage();
		storage.data.set(
			STORAGE_KEY,
			JSON.stringify({
				version: 1,
				meetings: [make()],
				colors: { IT301: 0 },
				style: 'minimal',
				label: '',
				unreadCount: 0,
				confirmedKey: null
			})
		);
		const loaded = createScheduleStore(storage);
		loaded.update('a', change);
		expect(first(loaded)).toEqual(make());
		expect(loaded.canUndo).toBe(false);
		expect(storage.writes).toBe(0);
	});

	it('changes several classes in one undo step', () => {
		const { store } = withClass();
		store.append([{ ...make(), id: 'b', days: [4] }], []);
		store.update(['a', 'b'], { code: 'IT 5' });
		expect(store.meetings.map(({ code }) => code)).toEqual(['IT 5', 'IT 5']);
		expect(store.colors).toEqual({ IT5: 0 });
		store.undo();
		expect(store.meetings.map(({ code }) => code)).toEqual([make().code, make().code]);
	});

	it('moves the color when the only class of a subject is renamed', () => {
		const { store } = withClass();
		store.update('a', { code: 'IT 310' });
		expect(store.colors).toEqual({ IT310: 0 });
	});
});

describe('doubts', () => {
	const ampm: ReadFlag = { kind: 'missing-ampm', field: 'start' };

	it.each([{ start: 500 }, { end: 600 }])('drops a missing AM or PM when %o', (change) => {
		const store = flagged(ampm);
		store.update('a', change);
		expect(left(store)).toEqual([]);
	});

	it('keeps it when something else changes', () => {
		const store = flagged(ampm);
		store.update('a', { days: [1], room: 'R1', start: 480 });
		expect(left(store)).toEqual(['missing-ampm/start']);
	});

	it.each([{ days: [1 as const] }, { start: 500 }, { end: 600 }])(
		'drops a pairing doubt on days when %o',
		(change) => {
			const store = flagged({ kind: 'pairing', field: 'days' });
			store.update('a', change);
			expect(left(store)).toEqual([]);
		}
	);

	it('drops a pairing doubt on the room only when the room changes', () => {
		const store = flagged({ kind: 'pairing', field: 'room' });
		store.update('a', { start: 500, days: [1] });
		expect(left(store)).toEqual(['pairing/room']);
		store.update('a', { room: 'R1' });
		expect(left(store)).toEqual([]);
	});

	it('drops only the doubts on the field that changed', () => {
		const store = flagged(
			{ kind: 'ambiguous-day', field: 'days' },
			{ kind: 'suspect-time', field: 'end' },
			{ kind: 'unread', field: 'code' }
		);
		store.update('a', { end: 600 });
		expect(left(store)).toEqual(['ambiguous-day/days', 'unread/code']);
		store.update('a', { days: [1] });
		store.update('a', { code: 'GE 5' });
		expect(left(store)).toEqual([]);
	});

	it('drops day and time doubts for no set time, even when those were empty', () => {
		const { store } = withClass({
			days: null,
			start: null,
			end: null,
			flags: [
				{ kind: 'unread', field: 'days' },
				{ kind: 'unread', field: 'start' },
				{ kind: 'unread', field: 'end' },
				{ kind: 'unread', field: 'room' }
			]
		});
		store.update('a', { noSetTime: true });
		expect(left(store)).toEqual(['unread/room']);
	});

	it('marks one kind as looked at without changing values', () => {
		const store = flagged(ampm, { kind: 'ambiguous-day', field: 'days' });
		store.answerFlags(['a'], 'missing-ampm', 'days');
		expect(first(store).flags.some((flag) => flag.confirmed)).toBe(false);
		store.answerFlags(['a'], 'missing-ampm');
		expect(first(store).flags).toEqual([
			{ ...ampm, confirmed: true },
			{ kind: 'ambiguous-day', field: 'days' }
		]);
		expect(first(store).start).toBe(480);
		store.undo();
		expect(first(store).flags[0]).toEqual(ampm);
	});

	it('adds no undo step when there is nothing to answer', () => {
		const storage = fakeStorage();
		const store = createScheduleStore(storage);
		store.add();
		const writes = storage.writes;
		store.answerFlags([first(store).id], 'unread');
		expect(storage.writes).toBe(writes);
		expect(undoSteps(store)).toBe(1);
	});
});

describe('many classes at once', () => {
	const many = (n: number, from = 0) =>
		Array.from({ length: n }, (_, i) => make({ id: `${from + i}` }));

	it('replaces the list and the unread count', () => {
		const { store } = withClass();
		store.replaceAll([make({ id: 'b', code: 'GE 5' })], lines(3));
		expect(store.meetings.map((m) => m.id)).toEqual(['b']);
		expect(store.unreadCount).toBe(3);
		expect(store.colors).toEqual({ IT301: 0, GE5: 1 });
	});

	it('appends and adds up the unread lines', () => {
		const { store } = withClass();
		store.append([make({ id: 'b' })], lines(2));
		store.append([], lines(1));
		expect(store.meetings.map((m) => m.id)).toEqual(['a', 'b']);
		expect(store.unreadCount).toBe(3);
	});

	it('gives a new id to a class whose id is taken', () => {
		const { store } = withClass();
		store.append([make()], []);
		expect(new Set(store.meetings.map((m) => m.id)).size).toBe(2);
		expect(store.savedOnDevice).toBe(true);
	});

	it('refuses more than 60 and changes nothing', () => {
		const { store } = withClass();
		const list = store.meetings;
		expect(() => store.replaceAll(many(61), [])).toThrow(RangeError);
		expect(() => store.append(many(60), lines(1))).toThrow(RangeError);
		expect(store.meetings).toBe(list);
		expect(store.unreadCount).toBe(0);
		store.append(many(59), []);
		expect(store.meetings).toHaveLength(60);
	});

	it('adds an unread line as a class, or dismisses it, in one undo step each', () => {
		const store = createScheduleStore(null);
		const [one, two] = lines(2);
		store.replaceAll([], [one!, two!]);
		const id = store.addUnread(one!);
		expect(store.meetings).toMatchObject([{ id, code: '', days: [0], start: 480 }]);
		expect(store.unreadLines).toEqual([two]);
		store.dismissUnread(two!);
		expect(store.unreadCount).toBe(0);
		store.undo();
		expect(store.unreadLines).toEqual([two]);
		store.undo();
		expect(store.meetings).toEqual([]);
		expect(store.unreadLines).toEqual([one, two]);
		// Already used, so a second tap does nothing
		store.addUnread(one!);
		expect(store.addUnread(one!)).toBe('');
		expect(store.meetings).toHaveLength(1);
	});

	it('saves only the number of unread lines, and lets the old ones be dismissed', () => {
		const { store, storage } = withClass();
		store.append([], lines(2));
		expect(storage.data.get(STORAGE_KEY)).not.toContain('line 0');
		const later = createScheduleStore(storage);
		expect(later.unreadCount).toBe(2);
		expect(later.unreadLines).toEqual([]);
		later.append([], lines(1));
		later.dismissUnread(null);
		expect(later.unreadCount).toBe(1);
		expect(later.unreadLines).toHaveLength(1);
	});

	it('brings back the old classes and unread lines after undoing a paste', () => {
		const { store } = withClass();
		const old = lines(1);
		store.append([], old);
		store.replaceAll([make({ id: 'b', code: 'GE 5' })], lines(3));
		store.undo();
		expect(first(store).code).toBe('IT 301');
		expect(store.unreadLines).toEqual(old);
		expect(store.unreadCount).toBe(1);
	});

	it('keeps an unread line when the list is full', () => {
		const store = createScheduleStore(null);
		const [line] = lines(1);
		store.replaceAll(many(60), [line!]);
		expect(store.addUnread(line!)).toBe('');
		expect(store.unreadCount).toBe(1);
	});
});

describe('confirming', () => {
	it('confirms a good list, unlocks again after undoing an edit', () => {
		const { store, storage } = withClass();
		expect(store.canConfirm).toBe(true);
		store.confirm();
		expect(store.confirmed).toBe(true);
		expect(createScheduleStore(storage).confirmed).toBe(true);
		store.update('a', { start: 500 });
		expect(store.confirmed).toBe(false);
		store.undo();
		expect(store.confirmed).toBe(true);
	});

	it('does nothing while something blocks', () => {
		const { store, storage } = withClass({ code: '' });
		const writes = storage.writes;
		store.confirm();
		expect(store.confirmed).toBe(false);
		expect(saved(storage).confirmedKey).toBeNull();
		expect(storage.writes).toBe(writes);
	});

	it('is not confirmed while unread lines are left', () => {
		const { store } = withClass();
		store.confirm();
		store.append([], lines(1));
		expect(store.confirmed).toBe(false);
		expect(store.canConfirm).toBe(false);
	});

	it('stays confirmed when the style changes', () => {
		const { store } = withClass();
		store.confirm();
		store.setStyle('colorful');
		expect(store.confirmed).toBe(true);
	});

	it('works out issues from the list', () => {
		const { store } = withClass({ code: '' });
		expect(store.issues.map((i) => i.kind)).toEqual(['missing-code']);
		store.update('a', { code: 'X' });
		expect(store.issues).toEqual([]);
	});
});

describe('undo', () => {
	it('does nothing with no steps', () => {
		const storage = fakeStorage();
		const store = createScheduleStore(storage);
		store.undo();
		expect(store.meetings).toEqual([]);
		expect(storage.writes).toBe(0);
	});

	it('keeps 50 steps', () => {
		const { store } = withClass();
		for (let i = 0; i < 50; i++) store.update('a', { start: i });
		expect(undoSteps(store)).toBe(50);
		expect(first(store).start).toBe(480);
	});

	it('does not count style or label', () => {
		const store = createScheduleStore(null);
		store.setStyle('dark');
		store.setLabel('A');
		expect(store.canUndo).toBe(false);
	});

	it('brings back colors', () => {
		const { store } = withClass();
		store.update('a', { code: 'IT 310' });
		store.undo();
		expect(store.colors).toEqual({ IT301: 0 });
	});
});

describe('after a reload', () => {
	it('does not let undo bring back an old title', () => {
		const { store, storage } = withClass();
		store.setLabel('old');
		const again = createScheduleStore(storage);
		again.update('a', { start: 500 });
		again.setLabel('new');
		again.undo();
		expect(again.label).toBe('new');
	});

	it('knows its own saved copy, whatever order the fields are in', () => {
		const { store } = withClass();
		store.update('a', { name: 'Ethics', room: 'R1' });
		const storage = fakeStorage();
		createScheduleStore(storage).replaceAll(store.meetings, []);
		const written = saved(storage);
		const reordered = written.meetings.map((m) => Object.fromEntries(Object.entries(m).reverse()));
		store.syncFrom(JSON.stringify({ ...written, meetings: reordered }));
		expect(undoSteps(store)).toBe(2);
	});
});

describe('label and style', () => {
	it('trims the label and ignores one that is too long', () => {
		const storage = fakeStorage();
		const store = createScheduleStore(storage);
		store.setLabel('  BSIT 3A ');
		store.setLabel('x'.repeat(41));
		expect(store.label).toBe('BSIT 3A');
		expect(saved(storage).label).toBe('BSIT 3A');
	});
});

describe('clear', () => {
	it('empties everything, removes the saved copy and can be undone', () => {
		const { store, storage } = withClass();
		store.setLabel('BSIT 3A');
		store.setStyle('dark');
		store.clear();
		expect(store.meetings).toEqual([]);
		expect(store.colors).toEqual({});
		expect(store.label).toBe('');
		expect(store.style).toBe('dark');
		expect(storage.data.has(STORAGE_KEY)).toBe(false);
		store.undo();
		expect(store.meetings).toHaveLength(1);
		expect(store.label).toBe('BSIT 3A');
		expect(saved(storage).label).toBe('BSIT 3A');
	});

	it('leaves the label alone when undoing other steps', () => {
		const { store } = withClass();
		store.setLabel('A');
		store.update('a', { start: 500 });
		store.setLabel('B');
		store.undo();
		expect(store.label).toBe('B');
	});

	it('adds no step when there is nothing to clear', () => {
		const store = createScheduleStore(null);
		store.clear();
		expect(store.canUndo).toBe(false);
	});
});

describe('saving', () => {
	it('says when a write fails, and again when one works', () => {
		const { store, storage } = withClass();
		storage.failing = true;
		store.add();
		expect(store.savedOnDevice).toBe(false);
		expect(store.meetings).toHaveLength(2);
		storage.failing = false;
		store.add();
		expect(store.savedOnDevice).toBe(true);
		expect(saved(storage).meetings).toHaveLength(3);
	});
});

describe('syncFrom', () => {
	function two() {
		const { store, storage } = withClass();
		const other = fakeStorage();
		const second = createScheduleStore(other);
		second.replaceAll([make({ id: 'b', code: 'GE 5' })], lines(1));
		second.setLabel('other');
		second.setStyle('dark');
		return { store, storage, raw: other.data.get(STORAGE_KEY)! };
	}

	it('takes the other version as one undo step, without saving', () => {
		const { store, storage, raw } = two();
		const writes = storage.writes;
		store.syncFrom(raw);
		expect(first(store).code).toBe('GE 5');
		expect(store.colors).toEqual({ GE5: 0 });
		expect(store.unreadCount).toBe(1);
		expect(store.label).toBe('other');
		expect(store.style).toBe('dark');
		expect(storage.writes).toBe(writes);
		store.undo();
		expect(first(store).code).toBe('IT 301');
		expect(store.label).toBe('');
		expect(saved(storage).meetings[0]!.code).toBe('IT 301');
	});

	it('adds no step when the classes are the same', () => {
		const { store, storage } = withClass();
		const before = saved(storage);
		store.syncFrom(JSON.stringify({ ...before, style: 'dark' }));
		expect(store.style).toBe('dark');
		expect(undoSteps(store)).toBe(1);
	});

	it('ignores data that fails the check', () => {
		const { store } = withClass();
		store.syncFrom('{"version":2}');
		store.syncFrom('nonsense');
		expect(store.meetings).toHaveLength(1);
		expect(undoSteps(store)).toBe(1);
	});

	it('takes null as cleared, and can bring the list back', () => {
		const { store, storage } = withClass();
		const writes = storage.writes;
		store.syncFrom(null);
		expect(store.meetings).toEqual([]);
		expect(storage.writes).toBe(writes);
		expect(storage.data.has(STORAGE_KEY)).toBe(true);
		store.undo();
		expect(store.meetings).toHaveLength(1);
	});
});

it('stores text without hidden characters', () => {
	const { store } = withClass();
	store.update('a', { code: 'IT\t302\u200b', name: 'Net\u0007work', room: '\u200b' });
	expect(first(store)).toMatchObject({ code: 'IT 302', name: 'Network' });
	expect(first(store).room).toBeUndefined();
	store.setLabel(' BSIT\u200b 3A ');
	expect(store.label).toBe('BSIT 3A');
});

describe('shared schedules', () => {
	const shared = (code: string) => ({
		meetings: [make({ id: code, code })],
		colors: { [code.replace(' ', '')]: 7 },
		style: 'dark' as const,
		label: 'Theirs'
	});
	const code = (store: ScheduleStore) => store.meetings[0]?.code;

	function withMine() {
		const { store, storage } = withClass();
		store.setLabel('Mine');
		store.confirm();
		return { store, storage };
	}

	it('opens as an own copy, unconfirmed, with its colors, style and title', () => {
		const storage = fakeStorage();
		const store = createScheduleStore(storage);
		store.openShared(shared('GE 5'));
		expect(store).toMatchObject({ colors: { GE5: 7 }, style: 'dark', label: 'Theirs' });
		expect(store.confirmed).toBe(false);
		expect(store.canConfirm).toBe(true);
		expect(store.previous).toBeNull();
		expect(createScheduleStore(storage).meetings).toEqual(store.meetings);
	});

	it('keeps what was here, and brings all of it back after a refresh', () => {
		const { store, storage } = withMine();
		store.openShared(shared('GE 5'));
		const later = createScheduleStore(storage);
		expect(code(later)).toBe('GE 5');
		expect(later.previous!.label).toBe('Mine');
		later.restorePrevious();
		expect(code(later)).toBe('IT 301');
		expect(later).toMatchObject({ label: 'Mine', style: 'minimal', confirmed: true });
		expect(later.previous).toBeNull();
		expect(storage.data.has(PREVIOUS_KEY)).toBe(false);
	});

	it('undoes opening, restoring and deleting in one step each', () => {
		const { store, storage } = withMine();
		store.openShared(shared('GE 5'));
		store.restorePrevious();
		store.undo();
		expect(code(store)).toBe('GE 5');
		expect(store.label).toBe('Theirs');
		expect(store.previous!.label).toBe('Mine');
		store.dropPrevious();
		expect(storage.data.has(PREVIOUS_KEY)).toBe(false);
		store.undo();
		expect(storage.data.has(PREVIOUS_KEY)).toBe(true);
		store.undo();
		expect(code(store)).toBe('IT 301');
		expect(store).toMatchObject({ label: 'Mine', style: 'minimal', previous: null });
		expect(storage.data.has(PREVIOUS_KEY)).toBe(false);
	});

	it('keeps the own schedule when a second link is opened', () => {
		const { store } = withMine();
		store.openShared(shared('GE 5'));
		expect(store.losesPrevious).toBe(false);
		store.openShared(shared('GE 6'));
		expect(store.previous!.label).toBe('Mine');
	});

	it('says when a second link would push it out, because the first copy was changed', () => {
		const { store } = withMine();
		store.openShared(shared('GE 5'));
		store.update('GE 5', { room: 'R1' });
		expect(store.losesPrevious).toBe(true);
		store.openShared(shared('GE 6'));
		expect(store.previous!.meetings[0]!.room).toBe('R1');
	});

	it('keeps the previous schedule when the list was cleared', () => {
		const { store } = withMine();
		store.openShared(shared('GE 5'));
		store.clear();
		expect(store.losesPrevious).toBe(false);
		store.openShared(shared('GE 6'));
		expect(store.previous!.label).toBe('Mine');
	});

	it('works without storage, and ignores a damaged backup', () => {
		const { store, storage } = withMine();
		storage.failing = true;
		store.openShared(shared('GE 5'));
		expect(store.savedOnDevice).toBe(false);
		store.restorePrevious();
		expect(code(store)).toBe('IT 301');

		const broken = fakeStorage();
		broken.data.set(PREVIOUS_KEY, '{"state":{}}');
		expect(createScheduleStore(broken).previous).toBeNull();
	});

	it('never deletes the backup when the restored schedule could not be saved', () => {
		const { store, storage } = withMine();
		store.openShared(shared('GE 5'));
		storage.setItem = () => {
			throw new Error('QuotaExceededError');
		};
		store.restorePrevious();
		expect(code(store)).toBe('IT 301');
		expect(store.savedOnDevice).toBe(false);
		expect(storage.data.has(PREVIOUS_KEY)).toBe(true);
	});

	it('leaves the saved schedule alone when there was no room for the backup', () => {
		const { store, storage } = withMine();
		const write = storage.setItem;
		storage.setItem = function (key, value) {
			if (key === PREVIOUS_KEY) throw new Error('QuotaExceededError');
			write.call(this, key, value);
		};
		store.openShared(shared('GE 5'));
		expect(code(store)).toBe('GE 5');
		expect(store.savedOnDevice).toBe(false);
		expect(saved(storage).label).toBe('Mine');
		// Nothing done after that may write over it either
		store.confirm();
		store.setStyle('minimal');
		store.clear();
		expect(store.savedOnDevice).toBe(false);
		expect(createScheduleStore(storage).label).toBe('Mine');
		// Once there is room again, both are saved
		storage.setItem = write;
		store.undo();
		expect(store.savedOnDevice).toBe(true);
		const later = createScheduleStore(storage);
		expect(code(later)).toBe('GE 5');
		expect(later.previous!.label).toBe('Mine');
	});

	/** What a refresh would find of the student's own schedule */
	const kept = (storage: ReturnType<typeof fakeStorage>) => {
		const later = createScheduleStore(storage);
		return [later.label, later.previous?.label].includes('Mine');
	};
	const failFor = (storage: ReturnType<typeof fakeStorage>, ...keys: string[]) => {
		const write = storage.setItem;
		storage.setItem = function (key, value) {
			if (keys.includes(key)) throw new Error('QuotaExceededError');
			write.call(this, key, value);
		};
	};

	it('never loses the own schedule when Undo can only save halfway', () => {
		const opened = withMine();
		opened.store.openShared(shared('GE 5'));
		failFor(opened.storage, STORAGE_KEY);
		opened.store.undo();
		expect(opened.store.savedOnDevice).toBe(false);
		expect(kept(opened.storage)).toBe(true);

		const restored = withMine();
		restored.store.openShared(shared('GE 5'));
		restored.store.restorePrevious();
		failFor(restored.storage, PREVIOUS_KEY);
		restored.store.undo();
		expect(restored.store.savedOnDevice).toBe(false);
		expect(kept(restored.storage)).toBe(true);
	});

	it('does not say all is saved when only the backup could be removed', () => {
		const { store, storage } = withMine();
		failFor(storage, STORAGE_KEY, PREVIOUS_KEY);
		store.openShared(shared('GE 5'));
		store.dropPrevious();
		expect(store.savedOnDevice).toBe(false);
	});

	it('trades places with a shared copy that was worked on', () => {
		const { store } = withMine();
		store.openShared(shared('GE 5'));
		store.update('GE 5', { room: 'R1' });
		store.restorePrevious();
		expect(code(store)).toBe('IT 301');
		expect(store.previous!.meetings[0]).toMatchObject({ code: 'GE 5', room: 'R1' });
		// The own schedule is not taken for an unchanged copy, so the next link keeps it
		expect(store.losesPrevious).toBe(true);
		store.openShared(shared('GE 6'));
		expect(store.previous!.label).toBe('Mine');
	});

	it('keeps the own schedule when Undo follows a restore in another tab', () => {
		const { store: one, storage } = withMine();
		one.openShared(shared('GE 5'));
		const two = createScheduleStore(storage);
		one.restorePrevious();
		two.syncFrom(storage.data.get(STORAGE_KEY)!);
		two.syncPrevious(storage.data.get(PREVIOUS_KEY) ?? null);
		expect(two).toMatchObject({ label: 'Mine', previous: null });
		two.undo();
		expect(code(two)).toBe('GE 5');
		expect(two.previous!.label).toBe('Mine');
		expect(kept(storage)).toBe(true);
	});

	it('takes what another tab did with the previous schedule', () => {
		const { store, storage } = withMine();
		store.openShared(shared('GE 5'));
		const raw = storage.data.get(PREVIOUS_KEY)!;
		store.syncPrevious(null);
		expect(store.previous).toBeNull();
		store.syncPrevious(raw);
		expect(store.previous!.label).toBe('Mine');
	});
});
