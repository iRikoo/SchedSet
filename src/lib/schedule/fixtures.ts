import type { Day, Meeting } from './types.ts';

/** Made-up schedules for tests and for checking how things look */

let count = 0;
function make(
	code: string,
	days: Day[] | null,
	start: number | null,
	end: number | null,
	more: Partial<Meeting> = {}
): Meeting {
	return { id: `sample-${++count}`, code, days, start, end, flags: [], ...more };
}
const at = (hour: number, minute = 0) => hour * 60 + minute;

/** A full load: 12 subjects, two of them with a lab, and one with no set time */
export const twelveSubjects: Meeting[] = [
	make('IT 301', [1, 3], at(13), at(14, 30), {
		name: 'Information Assurance and Security',
		type: 'lec',
		room: 'R204'
	}),
	make('IT 301', [4], at(7), at(10), {
		name: 'Information Assurance and Security',
		type: 'lab',
		room: 'CL2'
	}),
	make('IT 302', [0, 2], at(9), at(10, 30), {
		name: 'Systems Integration',
		type: 'lec',
		room: 'R301'
	}),
	make('IT 302', [5], at(8), at(11), { name: 'Systems Integration', type: 'lab', room: 'CL1' }),
	make('IT 303', [0, 2], at(10, 30), at(12), { name: 'Networking 2', room: 'R302' }),
	make('MATH 12', [1, 3], at(7, 30), at(9), { name: 'Discrete Mathematics', room: 'AS 165' }),
	make('STAT 1', [1, 3], at(9), at(10, 30), { name: 'Statistics', room: 'AS 166' }),
	make('GE 5', [0, 2], at(13), at(14, 30), { name: 'Purposive Communication', room: 'LR1' }),
	make('GE 8', [0, 2], at(14, 30), at(16), { name: 'Ethics', room: 'LR2' }),
	make('FIL 2', [1, 3], at(14, 30), at(16), { name: 'Panitikang Pilipino', room: 'LR3' }),
	make('RIZAL', [4], at(13), at(16), { name: 'Life and Works of José Rizal', room: 'Online' }),
	make('PE 3', [2], at(16), at(18), { name: 'Individual and Dual Sports', room: 'GYM' }),
	make('ELEC 1', [4], at(10, 30), at(12), { name: 'IT Elective: Señales y Sistemas' }),
	make('NSTP 1', null, null, null, { name: 'CWTS', room: 'TBA', noSetTime: true })
];

export const sevenDays: Meeting[] = [
	make('CS 1', [0, 1, 2, 3, 4, 5, 6], at(6), at(7), { room: 'R1' }),
	make('CS 2', [6], at(13), at(15), { room: 'R2' }),
	make('CS 3', [5], at(18), at(21, 30), { room: 'R3' })
];

/** Three at once on Monday, a chain on Tuesday, and back-to-back classes on Wednesday that don't clash */
export const overlapping: Meeting[] = [
	make('AAA 1', [0], at(9), at(11)),
	make('BBB 1', [0], at(9, 30), at(10, 30)),
	make('CCC 1', [0], at(10), at(12)),
	make('DDD 1', [1], at(8), at(10)),
	make('EEE 1', [1], at(9), at(11)),
	make('FFF 1', [1], at(10), at(12)),
	make('GGG 1', [2], at(8), at(9)),
	make('HHH 1', [2], at(9), at(10))
];

export const shortClasses: Meeting[] = [
	make('LONGCODE 1234567890', [0], at(8), at(8, 15), {
		name: 'A very long subject name that can never fit inside a fifteen minute block at all',
		type: 'lab',
		room: 'Engineering Building, Annex 2, Room 1204'
	}),
	make('PE 1', [2], at(9), at(9, 30), { room: 'GYM' })
];

export const noSetTime: Meeting[] = [
	make('NSTP 1', null, null, null, { noSetTime: true, room: 'TBA' }),
	make('THESIS', null, null, null, { noSetTime: true, name: 'Thesis Writing' })
];
