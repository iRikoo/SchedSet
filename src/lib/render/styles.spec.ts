import { describe, expect, it } from 'vitest';
import { COLOR_SLOTS } from '../schedule/schema.ts';
import { printColors, STYLES } from './styles.ts';

function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((at) => {
		const c = parseInt(hex.slice(at, at + 2), 16) / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
	const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
	return (high! + 0.05) / (low! + 0.05);
}

describe.each(Object.entries(STYLES))('%s style', (_, style) => {
	it('has a slot for every color', () => {
		expect(style.slots).toHaveLength(COLOR_SLOTS);
	});

	it('writes six-digit colors', () => {
		const all = [style.background, style.text, style.muted, style.line];
		for (const slot of style.slots) all.push(slot.fill, slot.code, slot.text, slot.edge);
		for (const color of all) expect(color).toMatch(/^#[0-9a-f]{6}$/);
	});

	it('keeps every text readable', () => {
		for (const slot of style.slots) {
			expect(contrast(slot.code, slot.fill)).toBeGreaterThanOrEqual(4.5);
			expect(contrast(slot.text, slot.fill)).toBeGreaterThanOrEqual(4.5);
		}
		expect(contrast(style.text, style.background)).toBeGreaterThanOrEqual(4.5);
		expect(contrast(style.muted, style.background)).toBeGreaterThanOrEqual(4.5);
	});

	it('tells the 12 subjects apart', () => {
		expect(new Set(style.slots.map((slot) => slot.edge)).size).toBe(COLOR_SLOTS);
	});
});

describe('printColors', () => {
	it('prints the dark style light, and the others as they are', () => {
		expect(luminance(printColors('dark').background)).toBeGreaterThan(0.9);
		expect(printColors('minimal')).toBe(STYLES.minimal);
		expect(printColors('colorful')).toBe(STYLES.colorful);
	});
});
