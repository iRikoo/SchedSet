export type Column =
	| 'code'
	| 'name'
	| 'type'
	| 'days'
	| 'time'
	| 'start'
	| 'end'
	| 'schedule'
	| 'room'
	/** Known, and of no use here. The names of teachers are dropped with these. */
	| 'ignored';

const NAMES: [Column, RegExp][] = [
	['ignored', /^(instructors?|professors?|prof|faculty|teachers?|adviser)( name)?$/],
	[
		'ignored',
		/^(units?|credits?|credit units?|(lec|lab|total|no of|load) (units?|hrs|hours)|hrs|hours|lec|lab)$/
	],
	[
		'ignored',
		/^(sections?|sec|block|class|class (no|number|size|section|type)|year|yr|yr sec|course year section)$/
	],
	[
		'ignored',
		/^(no|#|s n|sn|batch(es)?|slots?|status|remarks?|grades?|(no of )?min(ute)?s|fees?|capacity|enrolled|seats?|action|select|prerequisites?|mode|modality|campus|college|dept|department)$/
	],
	['code', /^((subject|subj|course|crs|class|catalog) ?)?(code|no|nbr|number)$/],
	['code', /^(subjects?|subj|courses?)$/],
	[
		'name',
		/^((subject|subj|course|class) )?(descriptive )?(title|description|desc|name|descriptions?)$/
	],
	['type', /^(type|component|lec lab|lab lec)$/],
	['days', /^(days?|class days?)$/],
	['time', /^(time|times|time slot|class time|hour|periods?)$/],
	['start', /^((start|begin|beginning)( time)?|time (start|in|from)|from)$/],
	['end', /^((end|ending)( time)?|time (end|out|to)|to)$/],
	[
		'schedule',
		/^((class )?(schedules?|scheds?)|days? (and )?times?( (and )?rooms?)?|times? (and )?days?|meetings?|(schedule|sched) (and )?rooms?)$/
	],
	[
		'room',
		/^((class)?rooms?( (no|number|assignment))?|rm|venue|location|bldg (and )?(room|rm)|building|building room)$/
	]
];

export function columnOf(cell: string): Column | null {
	const name = cell
		.toLowerCase()
		.replace(/\(s\)/g, 's')
		.replace(/[^a-z#]+/g, ' ')
		.trim();
	return NAMES.find(([, pattern]) => pattern.test(name))?.[0] ?? null;
}

/** The columns of a header row, or null when the row is not one */
export function readHeader(cells: readonly string[]): (Column | null)[] | null {
	const filled = cells.filter((cell) => cell.trim());
	if (filled.length < 2 || filled.some((cell) => /\d:\d|\d{3}/.test(cell))) return null;
	const columns = cells.map((cell) => (cell.trim() ? columnOf(cell) : null));
	const known = columns.filter(Boolean);
	const telling = known.filter((column) => column !== 'ignored' && column !== 'type');
	if (known.length < 2 || telling.length < 1 || known.length < filled.length / 2) return null;
	const kinds = new Set(known);
	const useful = ['code', 'days', 'time', 'start', 'schedule'].some((kind) =>
		kinds.has(kind as Column)
	);
	if (!useful) return null;

	// With both "Code" and "Subject", the second one is the name
	const codes = columns.flatMap((column, i) => (column === 'code' ? [i] : []));
	if (codes.length > 1) {
		const exact = codes.find((i) => /code|no\b|number/i.test(cells[i]!)) ?? codes[0]!;
		for (const i of codes) {
			if (i !== exact) columns[i] = kinds.has('name') ? 'ignored' : 'name';
		}
	}
	return columns;
}

/** A header copied as one run of words, which says nothing about where the columns are */
export function isHeaderText(text: string): boolean {
	const words = text.split(/[\s/|]+/).filter(Boolean);
	if (words.length < 3 || /\d/.test(text)) return false;
	const known = words.filter((word) => columnOf(word)).length;
	return known >= words.length * 0.6 && /\b(days?|times?|sched(ule)?)\b/i.test(text);
}
