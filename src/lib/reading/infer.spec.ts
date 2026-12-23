import { describe, expect, it } from 'vitest';
import { inferColumns } from './infer.ts';

const STAFF = [
	[
		'BSIT III-A',
		'512054',
		'BSIT2023',
		'COMP 6',
		'Applications Development',
		'07:00a',
		'09:00a',
		'S'
	],
	['BSIT III-A', '512055', 'BSIT2023', 'IT 16', 'Discrete Structures', '10:30a', '12:00p', 'TTH'],
	['BSIT III-A', '512061', 'BSIT2023', 'PHYS 1', 'Calculus-based Physics', '01:30p', '04:30p', 'S']
];
const ROOMS = ['SHL-LAB 3', 'JPL 207', 'TBA'];

describe('inferColumns', () => {
	it('tells the columns by what stands in them', () => {
		const rows = STAFF.map((row, i) => [...row, ROOMS[i]!]);
		expect(inferColumns(rows)).toEqual({
			width: 9,
			columns: ['ignored', 'ignored', 'ignored', 'code', 'name', 'start', 'end', 'days', 'room']
		});
	});

	it('finds a time written as one range', () => {
		const rows = [
			['IT 301', 'Networking', '9:00-10:00', 'MWF'],
			['IT 302', 'Databases', '10:00-11:00', 'TTh'],
			['IT 303', 'Security', '1:00 - 2:00 PM', 'F']
		];
		expect(inferColumns(rows)?.columns).toEqual(['code', 'name', 'time', 'days']);
	});

	it('knows a room with one letter', () => {
		const rows = [
			['IT 301', '9:00-10:00', 'MWF', 'R204'],
			['IT 302', '10:00-11:00', 'TTh', 'R205'],
			['IT 303', '1:00 - 2:00 PM', 'F', 'R204']
		];
		expect(inferColumns(rows)?.columns).toEqual(['code', 'time', 'days', 'room']);
	});

	it.each([
		['fewer than three rows', STAFF.slice(0, 2)],
		['no days', STAFF.map((row) => row.slice(0, 7))],
		['no time', STAFF.map((row) => [...row.slice(0, 5), row[7]!])],
		['no code', STAFF.map((row) => [row[0]!, row[4]!, row[5]!, row[6]!, row[7]!])]
	])('gives up with %s', (_, rows) => {
		expect(inferColumns(rows)).toBeNull();
	});
});
