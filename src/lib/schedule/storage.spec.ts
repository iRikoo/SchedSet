import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserStorage, readSaved, STORAGE_KEY } from './storage.ts';
import type { SavedState } from './types.ts';

const state: SavedState = {
	version: 1,
	meetings: [],
	colors: {},
	style: 'dark',
	label: 'BSIT 3A',
	unreadCount: 0,
	confirmedKey: null
};

afterEach(() => vi.unstubAllGlobals());

describe('readSaved', () => {
	it('reads saved work', () => {
		expect(readSaved(JSON.stringify(state))).toEqual(state);
	});

	it.each([
		['nothing', null],
		['broken JSON', '{"version":'],
		['another version', JSON.stringify({ ...state, version: 2 })],
		['another shape', '[1,2]']
	])('gives null for %s', (_, raw) => {
		expect(readSaved(raw)).toBeNull();
	});
});

describe('browserStorage', () => {
	it('keeps to one key', () => {
		expect(STORAGE_KEY).toBe('schedule.v1');
	});

	it('gives the browser storage', () => {
		const storage = { getItem: () => null, setItem() {}, removeItem() {} };
		vi.stubGlobal('localStorage', storage);
		expect(browserStorage()).toBe(storage);
	});

	it('gives null when there is none', () => {
		vi.stubGlobal('localStorage', undefined);
		expect(browserStorage()).toBeNull();
	});

	it('gives null when it is blocked', () => {
		vi.stubGlobal('localStorage', {
			getItem() {
				throw new Error('SecurityError');
			}
		});
		expect(browserStorage()).toBeNull();
	});
});
