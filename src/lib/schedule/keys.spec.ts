import { describe, expect, it } from 'vitest';
import { twelveSubjects } from './fixtures.ts';
import { contentKey, subjectKey } from './keys.ts';
import { LIMITS } from './schema.ts';

describe('subjectKey', () => {
	it.each(['IT 301', 'it301', 'IT-301', ' IT  301 ', 'ＩＴ 301'])(
		'reads %j as one subject',
		(code) => {
			expect(subjectKey(code)).toBe('IT301');
		}
	);

	it('stays inside the limit when capital letters are longer', () => {
		expect(subjectKey('ß'.repeat(LIMITS.code)).length).toBe(LIMITS.code);
	});
});

describe('contentKey', () => {
	const [first, ...rest] = twelveSubjects;
	const change = (more: object) => contentKey([{ ...first!, ...more }, ...rest]);
	const key = contentKey(twelveSubjects);

	it('ignores ids, doubts and the order of the list', () => {
		expect(change({ id: 'other' })).toBe(key);
		expect(change({ flags: [{ kind: 'missing-ampm', field: 'start' }] })).toBe(key);
		expect(contentKey([...twelveSubjects].reverse())).toBe(key);
	});

	it.each([
		{ code: 'IT 999' },
		{ name: 'Other' },
		{ type: 'lab' },
		{ days: [1] },
		{ start: 785 },
		{ end: 875 },
		{ room: 'R1' }
	])('changes with %j', (more) => {
		expect(change(more)).not.toBe(key);
	});

	it('tells a missing schedule from one with no set time', () => {
		const empty = { ...first!, days: null, start: null, end: null };
		expect(contentKey([empty])).not.toBe(contentKey([{ ...empty, noSetTime: true }]));
	});
});
