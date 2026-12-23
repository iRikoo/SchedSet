import { assignColors } from './colors.ts';
import { newId } from './id.ts';
import { contentKey } from './keys.ts';
import { LIMITS, meetingSchema, savedStateSchema } from './schema.ts';
import { readSaved, STORAGE_KEY, type DeviceStorage } from './storage.ts';
import type { Field, Meeting, SavedState, ScheduleStore, StyleName, UnreadLine } from './types.ts';
import { validate } from './validate.ts';

const UNDO_STEPS = 50;
const FIELDS: readonly Field[] = ['code', 'type', 'days', 'start', 'end', 'room'];

type SavedWork = Pick<SavedState, 'meetings' | 'colors' | 'unreadCount' | 'confirmedKey'>;
/** What undo brings back. The unread lines are here too, but save() leaves them out. */
type Work = SavedWork & { unread: readonly UnreadLine[] };
/** The label is only kept for steps that replace everything, so other undos leave it alone */
type Step = Work & { label?: string };

const EMPTY: Work = { meetings: [], colors: {}, unreadCount: 0, confirmedKey: null, unread: [] };

/** Picks the fields out, so a whole saved state never carries its title or style into a step */
const workOf = ({ meetings, colors, unreadCount, confirmedKey }: SavedWork): Work => ({
	meetings,
	colors,
	unreadCount,
	confirmedKey,
	unread: []
});

// Checked data comes back with its fields in another order, so order must not count
const sortKeys = (_: string, value: unknown) =>
	value && typeof value === 'object' && !Array.isArray(value)
		? Object.fromEntries(Object.entries(value).sort())
		: value;
const same = (a: unknown, b: unknown) =>
	JSON.stringify(a, sortKeys) === JSON.stringify(b, sortKeys);

/** The class with the change made, tidied the way it is stored. Flags are left as they were. */
function changed(m: Meeting, change: Parameters<ScheduleStore['update']>[1]): Meeting {
	const next: Meeting = { ...m };

	if (change.code !== undefined) next.code = change.code.trim();
	for (const field of ['name', 'room'] as const) {
		if (!(field in change)) continue;
		const text = change[field]?.trim();
		if (text) next[field] = text;
		else delete next[field];
	}
	if ('type' in change) {
		if (change.type) next.type = change.type;
		else delete next.type;
	}
	if (change.days !== undefined) {
		const days = [...new Set(change.days)].sort((a, b) => a - b);
		next.days = days.length ? days : null;
	}
	if (change.start !== undefined) next.start = change.start;
	if (change.end !== undefined) next.end = change.end;

	if (change.noSetTime) {
		next.noSetTime = true;
		next.days = next.start = next.end = null;
	} else if ('noSetTime' in change || next.days || next.start !== null || next.end !== null) {
		delete next.noSetTime;
	}
	return next;
}

/** The doubts an edit has not answered */
function remainingFlags(before: Meeting, after: Meeting, noSetTime: boolean): Meeting['flags'] {
	const edited = new Set(FIELDS.filter((field) => !same(before[field], after[field])));
	// Saying there is no set time answers every doubt about when, even if those were empty already
	if (noSetTime) edited.add('days').add('start').add('end');

	return before.flags.filter((flag) => {
		if (edited.has(flag.field)) return false;
		if (flag.kind === 'missing-ampm') return !edited.has('end');
		if (flag.kind === 'pairing' && flag.field === 'days') {
			return !edited.has('start') && !edited.has('end');
		}
		return true;
	});
}

export function createScheduleStore(storage: DeviceStorage | null): ScheduleStore {
	let loaded: SavedState | null = null;
	let readable = storage !== null;
	try {
		loaded = readSaved(storage?.getItem(STORAGE_KEY) ?? null);
	} catch {
		readable = false;
	}

	// Raw state, replaced and never mutated, so what is saved and handed out is plain data
	let work = $state.raw<Work>(loaded ? workOf(loaded) : EMPTY);
	let style = $state.raw<StyleName>(loaded?.style ?? 'minimal');
	let label = $state.raw(loaded?.label ?? '');
	let steps = $state.raw<readonly Step[]>([]);
	let savedOnDevice = $state.raw(readable);

	const issues = $derived(validate(work.meetings, work.unreadCount));
	const canConfirm = $derived(work.meetings.length > 0 && !issues.some((issue) => issue.blocks));
	const confirmed = $derived(canConfirm && work.confirmedKey === contentKey(work.meetings));

	function write(action: (target: DeviceStorage) => void) {
		if (!storage) return;
		try {
			action(storage);
			savedOnDevice = true;
		} catch {
			savedOnDevice = false;
		}
	}

	function save() {
		const { meetings, colors, unreadCount, confirmedKey } = work;
		const state = { version: 1, meetings, colors, style, label, unreadCount, confirmedKey };
		write((target) => {
			// Anything that fails the check would be thrown away on the next visit
			target.setItem(STORAGE_KEY, JSON.stringify(savedStateSchema.parse(state)));
		});
	}

	function remember(withLabel = false) {
		const step: Step = withLabel ? { ...work, label } : work;
		steps = [...steps, step].slice(-UNDO_STEPS);
	}

	function commit(next: Partial<Work>) {
		remember();
		work = { ...work, ...next };
		save();
	}

	function setMeetings(meetings: Meeting[], renamed?: { from: string; to: string }) {
		commit({ meetings, colors: assignColors(work.colors, meetings, renamed) });
	}

	function load(
		incoming: readonly Meeting[],
		kept: readonly Meeting[],
		unread: readonly UnreadLine[],
		unreadCount: number
	) {
		if (kept.length + incoming.length > LIMITS.meetings) {
			throw new RangeError(`A schedule holds at most ${LIMITS.meetings} classes`);
		}
		const ids = new Set(kept.map((m) => m.id));
		const added = incoming.map((meeting) => {
			// A plain copy, so later changes to what was passed in can't reach the list
			const copy: Meeting = JSON.parse(JSON.stringify(meeting));
			if (ids.has(copy.id)) copy.id = newId();
			ids.add(copy.id);
			return copy;
		});
		const meetings = [...kept, ...added];
		if (
			same(meetings, work.meetings) &&
			unreadCount === work.unreadCount &&
			same(unread, work.unread)
		) {
			return;
		}
		commit({ meetings, unreadCount, unread, colors: assignColors(work.colors, meetings) });
	}

	return {
		get meetings() {
			return work.meetings;
		},
		get colors() {
			return work.colors;
		},
		get style() {
			return style;
		},
		get label() {
			return label;
		},
		get unreadCount() {
			return work.unreadCount;
		},
		get unreadLines() {
			return work.unread;
		},
		get issues() {
			return issues;
		},
		get canConfirm() {
			return canConfirm;
		},
		get confirmed() {
			return confirmed;
		},
		get canUndo() {
			return steps.length > 0;
		},
		get savedOnDevice() {
			return savedOnDevice;
		},

		add() {
			if (work.meetings.length >= LIMITS.meetings) return '';
			const id = newId();
			setMeetings([
				...work.meetings,
				{ id, code: '', days: null, start: null, end: null, flags: [] }
			]);
			return id;
		},

		update(id, change) {
			const before = work.meetings.find((m) => m.id === id);
			if (!before) return;
			const after = changed(before, change);
			after.flags = remainingFlags(before, after, change.noSetTime === true);
			if (same(before, after) || !meetingSchema.safeParse(after).success) return;
			setMeetings(
				work.meetings.map((m) => (m === before ? after : m)),
				{ from: before.code, to: after.code }
			);
		},

		remove(id) {
			const meetings = work.meetings.filter((m) => m.id !== id);
			if (meetings.length < work.meetings.length) setMeetings(meetings);
		},

		answerFlags(ids, kind, field) {
			const asked = (f: Meeting['flags'][number]) =>
				f.kind === kind && (!field || f.field === field);
			let answered = false;
			const meetings = work.meetings.map((m) => {
				if (!ids.includes(m.id) || !m.flags.some((f) => asked(f) && !f.confirmed)) return m;
				answered = true;
				const flags = m.flags.map((f) => (asked(f) ? { ...f, confirmed: true as const } : f));
				return { ...m, flags };
			});
			if (answered) commit({ meetings });
		},

		replaceAll(meetings, unread) {
			load(meetings, [], unread, unread.length);
		},

		append(meetings, unread) {
			const lines = [...work.unread, ...unread];
			load(meetings, work.meetings, lines, work.unreadCount + unread.length);
		},

		addUnread(line) {
			if (!work.unread.includes(line)) return '';
			const blank = { code: '', days: null, start: null, end: null, flags: [] };
			const drafts = line.drafts.length ? line.drafts : [blank];
			if (work.meetings.length + drafts.length > LIMITS.meetings) return '';
			const added = drafts.map((draft) => ({ ...draft, id: newId() }));
			const rest = work.unread.filter((other) => other !== line);
			load(added, work.meetings, rest, work.unreadCount - 1);
			return added[0]!.id;
		},

		dismissUnread(line) {
			if (line && work.unread.includes(line)) {
				const unread = work.unread.filter((other) => other !== line);
				commit({ unread, unreadCount: work.unreadCount - 1 });
			} else if (!line && work.unreadCount > work.unread.length) {
				commit({ unreadCount: work.unread.length });
			}
		},

		confirm() {
			// Not an undo step: nothing in the list changes, so Undo would seem to do nothing
			if (!canConfirm || confirmed) return;
			work = { ...work, confirmedKey: contentKey(work.meetings) };
			save();
		},

		undo() {
			const step = steps.at(-1);
			if (!step) return;
			steps = steps.slice(0, -1);
			const { label: oldLabel, ...previous } = step;
			work = previous;
			label = oldLabel ?? label;
			save();
		},

		setStyle(next) {
			if (next === style) return;
			style = next;
			save();
		},

		setLabel(text) {
			const next = text.trim();
			if (next === label || next.length > LIMITS.label) return;
			label = next;
			save();
		},

		clear() {
			if (label || !same(work, EMPTY)) {
				remember(true);
				work = EMPTY;
				label = '';
			}
			write((target) => target.removeItem(STORAGE_KEY));
		},

		syncFrom(raw) {
			const other = raw === null ? null : readSaved(raw);
			if (raw !== null && !other) return;
			const next = other ? workOf(other) : EMPTY;
			// A change of style or title alone is not worth an undo step
			if (!same(next, { ...work, unread: [] })) {
				remember(true);
				work = next;
			}
			label = other?.label ?? '';
			style = other?.style ?? style;
		}
	};
}
