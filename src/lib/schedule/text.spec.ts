import { expect, it } from 'vitest';
import { cleanText, stripHidden } from './text.ts';

it('keeps what can be seen, on one line', () => {
	expect(cleanText('  Señales y\tSistemas\n2  ')).toBe('Señales y Sistemas 2');
	expect(cleanText('Art 👩‍🎨')).toBe('Art 👩‍🎨');
	expect(cleanText('\u202eIT 1\u2066\u200b\u0000')).toBe('IT 1');
	expect(cleanText('\u200e\ufeff')).toBe('');
});

it('leaves tabs and line breaks for the paste reader', () => {
	expect(stripHidden('IT 1\tMWF\n\u0007IT 2')).toBe('IT 1\tMWF\nIT 2');
});
