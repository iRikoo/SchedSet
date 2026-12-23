import { savedStateSchema } from './schema.ts';
import type { SavedState } from './types.ts';

export type DeviceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const STORAGE_KEY = 'schedule.v1';

/** null when the browser has no storage, or blocks it */
export function browserStorage(): DeviceStorage | null {
	try {
		// Blocked storage can throw on first touch, so try a read before handing it out
		localStorage.getItem(STORAGE_KEY);
		return localStorage;
	} catch {
		return null;
	}
}

/** null for anything the schema rejects */
export function readSaved(raw: string | null): SavedState | null {
	if (raw === null) return null;
	try {
		return savedStateSchema.safeParse(JSON.parse(raw)).data ?? null;
	} catch {
		return null;
	}
}
