import { describe, expect, it } from 'vitest';
import { cleanForXml } from './xml.ts';

describe('cleanForXml', () => {
	it('keeps normal text, accents, whole emoji and line breaks', () => {
		const text = '<text>Señales & 📚\n\tIT 301</text>';
		expect(cleanForXml(text)).toBe(text);
	});

	it('drops control characters that would break the picture', () => {
		expect(cleanForXml('IT\u0000 3\u000b01\u001f\uffff')).toBe('IT 301');
	});

	it('repairs an emoji that was cut in half, which could not be encoded', () => {
		const half = '1st Sem 📚'.slice(0, -1);
		expect(() => encodeURIComponent(half)).toThrow();
		expect(encodeURIComponent(cleanForXml(half))).toContain('1st%20Sem');
	});
});
