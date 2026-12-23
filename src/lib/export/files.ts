import { layout } from '#lib/render/layout.ts';
import { createMeasure, loadScheduleFont } from '#lib/render/measure.ts';
import { printColors, STYLES } from '#lib/render/styles.ts';
import type { Target } from '#lib/render/types.ts';
import type { Meeting, StyleName } from '#lib/schedule/types.ts';
import { drawPicture, free, loadFont } from './picture.ts';

/** Everything a file is made from */
export interface PictureJob {
	meetings: readonly Meeting[];
	colors: Readonly<Record<string, number>>;
	style: StyleName;
	label: string;
	target: Target;
}

export interface MadeFile {
	file: File;
	/** false: the letters may look different from the preview */
	fontOk: boolean;
}

async function draw(
	job: PictureJob,
	type: 'image/png' | 'image/jpeg',
	scale?: number
): Promise<{ blob: Blob; fontOk: boolean }> {
	// Text has to be measured in the schedule's font, not in whatever stood in for it
	await loadFont();
	await loadScheduleFont().catch(() => {});
	const colors = job.target.kind === 'a4' ? printColors(job.style) : STYLES[job.style];
	const drawing = layout(job.meetings, job.colors, job.target, createMeasure(), job.label);
	const { canvas, fontOk } = await drawPicture(drawing, colors, scale);
	const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.92));
	free(canvas);
	// Browsers give back nothing, not an error, when a picture is too large for them
	if (!blob?.size) throw new Error('The picture came out empty');
	return { blob, fontOk };
}

export async function makePng(job: PictureJob): Promise<MadeFile> {
	const { blob, fontOk } = await draw(job, 'image/png');
	return { file: new File([blob], 'schedule-wallpaper.png', { type: 'image/png' }), fontOk };
}

export async function makePdf(job: PictureJob): Promise<MadeFile> {
	// Loaded here so that nobody downloads it before asking for a PDF
	const { pdfFromJpeg } = await import('./pdf.ts');
	// 300 dpi, or 200 on a phone that can't
	const { blob, fontOk } = await draw(job, 'image/jpeg').catch(() =>
		draw(job, 'image/jpeg', 2 / 3)
	);
	const bytes = await pdfFromJpeg(new Uint8Array(await blob.arrayBuffer()));
	const file = new File([bytes as BlobPart], 'schedule-a4.pdf', { type: 'application/pdf' });
	return { file, fontOk };
}
