import { PDFDocument } from 'pdf-lib';

/** A4 on its side, in the points that PDFs are measured in */
const WIDTH = 841.89;
const HEIGHT = 595.28;

/** One page filled by one picture */
export async function pdfFromJpeg(jpeg: Uint8Array): Promise<Uint8Array> {
	const pdf = await PDFDocument.create();
	pdf.setTitle('Class schedule');
	const picture = await pdf.embedJpg(jpeg);
	pdf.addPage([WIDTH, HEIGHT]).drawImage(picture, { x: 0, y: 0, width: WIDTH, height: HEIGHT });
	return pdf.save();
}
