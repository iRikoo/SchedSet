import type { z } from 'zod';
import { previousSchema, savedStateSchema } from './schema.ts';

export type DeviceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const STORAGE_KEY = 'schedule.v1';
export const PREVIOUS_KEY = 'schedule.v1.previous';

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
function reader<T>(schema: z.ZodType<T>) {
	return (raw: string | null): T | null => {
		if (raw === null) return null;
		try {
			return schema.safeParse(JSON.parse(raw)).data ?? null;
		} catch {
			return null;
		}
	};
}

export const readSaved = reader(savedStateSchema);
export const readPrevious = reader(previousSchema);
