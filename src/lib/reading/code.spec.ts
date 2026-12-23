import { describe, expect, it } from 'vitest';
import { LIMITS } from '../schedule/schema.ts';
import { nameFrom, shortName, takeCode } from './code.ts';

describe('takeCode', () => {
	it.each([
		['IT 11 - Networking 2', 'IT 11'],
		['COMP 5 - Information Management', 'COMP 5'],
		['MATH 3C - Probability and Statistics', 'MATH 3C'],
		['PE 4 - Team Sports and Recreation', 'PE 4'],
		['IT 12 MT ELEC 3 - Interactive Multimedia Authoring', 'IT 12'],
		['CORE 101 Algebra', 'CORE 101']
	])('takes the code from %s', (text, code) => {
		expect(takeCode(text)?.code).toBe(code);
	});

	it.each(['Day 1', 'Day1', 'DAY7 9:00', 'Room 204', 'Section 2', 'BSIT 3A', 'Break Dancing'])(
		'finds no code in %s',
		(text) => {
			expect(takeCode(text)).toBeNull();
		}
	);
});

describe('nameFrom', () => {
	it.each([
		['- Networking 2', 'Networking'],
		[' Systems Admin A', 'Systems Admin'],
		[' Physics (Calculus) LEC', 'Physics (Calculus)']
	])('takes the name from %s', (text, name) => {
		expect(nameFrom(text)).toBe(name);
	});
});

describe('shortName', () => {
	it.each([
		['General Mathematics', 'General Mathematics'],
		['21ST CENTURY LITERATURE FROM THE PHILIPPINES AND THE WORLD', '21ST CENTURY'],
		['EMPOWERMENT TECHNOLOGIES', 'EMPOWERMENT'],
		['Introduction to the Philosophy of Man', 'Introduction'],
		['Readings in the History', 'Readings'],
		['Science, Technology and Society', 'Science, Technology'],
		['Electroencephalographyandmore', '']
	])('shortens %s', (name, short) => {
		expect(shortName(name)).toBe(short);
		expect(short.length).toBeLessThanOrEqual(LIMITS.code);
	});
});
