import { PDFDocument, PDFName } from 'pdf-lib';
import { expect, it } from 'vitest';
import { pdfFromJpeg } from './pdf.ts';

/** Only the start of a JPEG, where its size is written: 3508 by 2480, 3 colors */
const jpeg = new Uint8Array([
	0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x09, 0xb0, 0x0d, 0xb4, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0
]);

it('makes one A4 page on its side, holding the picture', async () => {
	const pdf = await PDFDocument.load(await pdfFromJpeg(jpeg));
	expect(pdf.getPageCount()).toBe(1);
	expect(pdf.getPage(0).getSize()).toEqual({ width: 841.89, height: 595.28 });
	expect(pdf.getTitle()).toBe('Class schedule');
	const pictures = pdf.context
		.enumerateIndirectObjects()
		.map(([, object]) => ('dict' in object ? (object.dict as import('pdf-lib').PDFDict) : null))
		.filter((dict) => dict?.get(PDFName.of('Subtype')) === PDFName.of('Image'));
	expect(pictures).toHaveLength(1);
	expect(String(pictures[0]!.get(PDFName.of('Width')))).toBe('3508');
	expect(String(pictures[0]!.get(PDFName.of('Height')))).toBe('2480');
});
