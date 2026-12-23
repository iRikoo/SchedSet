import { takeCode } from './code.ts';
import type { Column } from './columns.ts';
import { readDays } from './days.ts';
import { NAMED_ROOM } from './row.ts';
import { tidy } from './tidy.ts';

const CLOCK = String.raw`\d{1,2}[:.]\d{2}(?::\d{2})?\s?(?:[AP]\.?(?:M\.?)?)?`;
export const ONE = new RegExp(`^${CLOCK}$`, 'i');
const RANGE = new RegExp(`^${CLOCK}\\s*(?:-|to)\\s*${CLOCK}$`, 'i');
const ROOM = /^(?:TB[AD]|N\/A|[A-Z][A-Z -]* ?\d{1,4}[A-Z]?)$/i;

/**
 * What the columns of a table hold, told by what stands in them, for a table whose row of headings is
 * missing. null unless there is a code, a day and a time.
 */
export function inferColumns(
	rows: readonly (readonly string[])[]
): { columns: (Column | null)[]; width: number } | null {
	const counts = new Map<number, number>();
	for (const { length } of rows) counts.set(length, (counts.get(length) ?? 0) + 1);
	const [width, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
	if (width < 4 || count < 3) return null;
	const table = rows.filter(({ length }) => length === width);
	const cells = Array.from({ length: width }, (_, i) =>
		table.map((row) => tidy(row[i]!)).filter(Boolean)
	);
	const columns: (Column | null)[] = Array.from({ length: width }, () => null);
	const share = (i: number, holds: (cell: string) => boolean) =>
		cells[i]!.length < 2 ? 0 : cells[i]!.filter(holds).length / cells[i]!.length;
	const find = (least: number, holds: (cell: string) => boolean, from = 0) =>
		columns.findIndex((column, i) => i >= from && !column && share(i, holds) >= least);

	const time = columns.findIndex((_, i) => share(i, (cell) => RANGE.test(cell)) >= 0.6);
	if (time >= 0) columns[time] = 'time';
	else {
		const isOne = (i: number) => i < width && share(i, (cell) => ONE.test(cell)) >= 0.6;
		const start = columns.findIndex((_, i) => isOne(i) && isOne(i + 1));
		if (start < 0) return null;
		[columns[start], columns[start + 1]] = ['start', 'end'];
	}
	const days = find(0.6, (cell) => cell.length <= 12 && readDays(cell.toUpperCase()) !== null);
	if (days < 0) return null;
	columns[days] = 'days';
	// The section and the year of the course are the same in every row
	const code = columns.findIndex(
		(column, i) =>
			!column && new Set(cells[i]).size > 1 && share(i, (cell) => takeCode(cell) !== null) >= 0.3
	);
	if (code < 0) return null;
	columns[code] = 'code';
	const isRoom = (cell: string) => ROOM.test(cell) || NAMED_ROOM.test(cell);
	const room = find(0.4, isRoom, code + 1);
	if (room >= 0) columns[room] = 'room';
	const size = (i: number) =>
		cells[i]!.reduce((sum, cell) => sum + cell.replace(/[^\p{L}]/gu, '').length, 0) /
		Math.max(1, cells[i]!.length);
	const name = columns.findIndex((column, i) => !column && i > code && size(i) >= 8);
	if (name >= 0) columns[name] = 'name';
	return { columns: columns.map((column) => column ?? 'ignored'), width };
}
