import { afterEach, expect, it, vi } from 'vitest';
import { newId } from './id.ts';

afterEach(() => vi.unstubAllGlobals());

it('gives a different id each time', () => {
	expect(new Set(Array.from({ length: 1000 }, newId)).size).toBe(1000);
});

it('works on addresses without HTTPS, where randomUUID is missing', () => {
	const real = crypto;
	vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) });
	expect(new Set(Array.from({ length: 1000 }, newId)).size).toBe(1000);
	expect(newId()).toMatch(/^[0-9a-f]{32}$/);
});
