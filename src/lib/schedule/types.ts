/** 0 = Monday, 6 = Sunday */
export type Day = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type Field = 'code' | 'type' | 'days' | 'start' | 'end' | 'room';

/**
 * One weekly class meeting. A subject with a lecture and a lab has two, with the same code.
 *
 * Text is stored trimmed and must fit LIMITS in schema.ts. A code or room that is too long is never
 * cut quietly: leave it empty and add an 'unread' flag. A long name may be cut with an ellipsis.
 */
export interface Meeting {
	id: string;
	/** '' means missing */
	code: string;
	name?: string;
	type?: 'lec' | 'lab';
	/** Monday first, no repeats. null means missing, and is never an empty list. */
	days: Day[] | null;
	/** Minutes from midnight, so 1:00 PM is 780. null means missing. */
	start: number | null;
	/** Up to 1440, which is midnight at the end of the day */
	end: number | null;
	room?: string;
	/** The school gave no schedule (TBA). Days, start and end are all null, and that is fine. */
	noSetTime?: true;
	/** Doubts from reading. Empty for typed classes. */
	flags: ReadFlag[];
}

export type FlagKind =
	| 'missing-ampm'
	| 'ambiguous-day'
	| 'suspect-time'
	| 'suspect-code'
	| 'unread'
	| 'pairing'
	| 'unclear';

/**
 * A doubt the student has to answer. The meeting already holds the suggested value.
 *
 * - missing-ampm: one per meeting, on 'start'. Editing the start or the end removes it.
 * - ambiguous-day: on 'days'.
 * - suspect-time: on the end that looks wrong.
 * - suspect-code: a code from a photo that ends in S, where a 5 may have been printed. On 'code', with
 *   the code it could be in `options`. One answer counts for every class with that code.
 * - unread: on the field that was left empty.
 * - pairing: on 'room' when only the room is in doubt, otherwise on 'days'. The one on 'days' is
 *   removed by editing the days, the start or the end.
 * - unclear: words of a photo that were hard to see. One per meeting, on the field that matters most.
 */
export interface ReadFlag {
	kind: FlagKind;
	field: Field;
	/** Only the piece of text it came from, never the whole line */
	raw?: string;
	/** Other values to offer as buttons, never the one already filled in. For AM or PM, both start and end. */
	options?: Partial<Pick<Meeting, 'code' | 'days' | 'start' | 'end' | 'room'>>[];
	confirmed?: true;
}

export type IssueKind =
	| 'missing-code'
	| 'missing-schedule'
	| 'invalid-range'
	| 'open-flag'
	| 'clash'
	| 'unusual-time'
	| 'unread-lines';

/** Worked out from the list every time, never stored */
export interface Issue {
	kind: IssueKind;
	/** The classes involved. Empty for 'unread-lines'. */
	ids: string[];
	/** true: the schedule can't be confirmed until this is fixed */
	blocks: boolean;
}

/** A line that looked like a class but could not be used. In memory only, never saved. */
export interface UnreadLine {
	text: string;
	/** 'list-full' is a class past the limit */
	reason: 'time-no-code' | 'code-no-time' | 'unknown-row' | 'list-full';
	/** What could be read from it, to start a class with. Usually one, more for several meetings. */
	drafts: Omit<Meeting, 'id'>[];
}

/** What reading a pasted schedule or a file gives back */
export interface ParseResult {
	meetings: Meeting[];
	leftovers: UnreadLine[];
	ignoredCount: number;
	layout: 'list' | 'grid' | 'none';
}

export type StyleName = 'minimal' | 'colorful' | 'dark';

/** Everything kept on the student's device */
export interface SavedState {
	version: 1;
	meetings: Meeting[];
	/** Subject code, as subjectKey() writes it, to color slot 0 to 11 */
	colors: Record<string, number>;
	style: StyleName;
	label: string;
	/** Unread lines not yet added or dismissed. The lines themselves are never saved. */
	unreadCount: number;
	/** contentKey() of the list when the student confirmed it, or null */
	confirmedKey: string | null;
}

/** The schedule that was here before a shared one was opened. Kept on the device, one at a time. */
export interface PreviousSchedule {
	state: SavedState;
	/** contentKey() of the shared schedule, to tell whether the student has changed it since */
	opened: string;
}

/** What the screens may read and do. The store is the only place that changes the schedule. */
export interface ScheduleStore {
	readonly meetings: readonly Meeting[];
	readonly colors: Readonly<Record<string, number>>;
	readonly style: StyleName;
	readonly label: string;
	readonly unreadCount: number;
	/** The unread lines themselves. Fewer than unreadCount after a refresh, because only the number is saved. */
	readonly unreadLines: readonly UnreadLine[];
	readonly issues: readonly Issue[];
	/** false while the list is empty or any issue blocks */
	readonly canConfirm: boolean;
	/** The list is the one the student confirmed, and nothing blocks. Unlocks saving and sharing. */
	readonly confirmed: boolean;
	readonly canUndo: boolean;
	/** What restorePrevious() would bring back */
	readonly previous: SavedState | null;
	/** Opening a shared schedule now would push out the one in `previous` */
	readonly losesPrevious: boolean;
	/** false when the browser refuses to keep data */
	readonly savedOnDevice: boolean;

	/** Adds an empty class and returns its id, or '' when the list is full */
	add(): string;
	/** One finished field is one undo step. Removes the flags on the fields that changed. */
	update(id: string | readonly string[], change: Partial<Omit<Meeting, 'id' | 'flags'>>): void;
	remove(id: string): void;
	/** Marks doubts of one kind as looked at, without changing any value */
	answerFlags(ids: readonly string[], kind: FlagKind, field?: Field): void;
	replaceAll(meetings: readonly Meeting[], unread: readonly UnreadLine[]): void;
	append(meetings: readonly Meeting[], unread: readonly UnreadLine[]): void;
	/** Adds what could be read from the line as a class, and returns its id, or '' when the list is full */
	addUnread(line: UnreadLine): string;
	/** The line is not a class. null dismisses every line whose text is gone. */
	dismissUnread(line: UnreadLine | null): void;
	confirm(): void;
	undo(): void;
	setStyle(style: StyleName): void;
	setLabel(label: string): void;
	/** Opens a shared schedule as the student's own copy, unconfirmed, and keeps what was here */
	openShared(shared: Pick<SavedState, 'meetings' | 'colors' | 'style' | 'label'>): void;
	/** What is here now becomes the previous one if the student has worked on it, and goes if not */
	restorePrevious(): void;
	dropPrevious(): void;
	/** Empties the list and removes the saved copy. Can be undone until the page closes. */
	clear(): void;
	/** Another tab saved this, or null if it cleared. Taken as one undo step, so nothing is lost. */
	syncFrom(raw: string | null): void;
	/** The same for the previous schedule, which is saved apart */
	syncPrevious(raw: string | null): void;
}
