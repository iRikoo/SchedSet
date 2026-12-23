import type { Day, Meeting, ReadFlag } from '../schedule/types.ts';

export interface Cell {
	text: string;
}

/** One line of a pasted schedule. A copied table keeps its cells, empty ones too. */
export interface Line {
	cells: Cell[];
	source: 'html' | 'tab' | 'space' | 'photo';
	/** Words of a photo that were hard to read */
	unclear?: string[];
}

/** What the whole text says about how its days and times are written */
export interface DocContext {
	/** H is used for Thursday somewhere, so TH may mean Tuesday and Thursday */
	usesH: boolean;
	/** Sa or Sat is used somewhere, so S may mean Sunday */
	usesSat: boolean;
	/** Some time like 0130 can't be a 24-hour one, so 0730 may not be either */
	packed12: boolean;
}

export const PLAIN: DocContext = { usesH: false, usesSat: false, packed12: false };

/** One meeting read from a row, before its code is known */
export type RowMeeting = Omit<Meeting, 'id' | 'code' | 'name'>;

export interface TimeRange {
	/** Where it stands in the text */
	from: number;
	to: number;
	/** No colon and no AM or PM. Only a time when it stands beside a day. */
	weak: boolean;
	start: number | null;
	end: number | null;
	flags: ReadFlag[];
}

export interface DaysRead {
	days: Day[] | null;
	flags: ReadFlag[];
	/** The pieces of a list such as T/W, to pair with a list of times */
	parts: Day[][];
}
