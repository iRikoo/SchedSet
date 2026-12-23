import englishUrl from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';
import coreUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import workerUrl from 'tesseract.js/dist/worker.min.js?url';
import type { Line } from '../reading/types.ts';
import { findWords } from './look.ts';
import type { Cleaned, Gray } from './pixels.ts';
import { weekFromWords } from './week.ts';
import { linesFromWords } from './words.ts';

/** Reads writing in a picture. Everything it needs comes from this site, and the picture stays here. */
type Reader = Awaited<ReturnType<typeof makeReader>>;

/** Longest side of the picture that is read. More only takes longer. */
export const LONGEST = 2400;

async function makeReader(onprogress: (share: number) => void) {
	const { default: tesseract } = await import('tesseract.js/dist/tesseract.esm.min.js');
	const listener = { onprogress };
	const worker = await new Promise<Awaited<ReturnType<typeof tesseract.createWorker>>>(
		(done, fail) => {
			const options = {
				workerPath: workerUrl,
				corePath: coreUrl,
				// It adds a file name of its own to this, which the "?" keeps out of the address
				langPath: `${englishUrl}?file=`,
				// A worker made from a blob would be held to the rules of the page
				workerBlobURL: false,
				// The browser already keeps these files
				cacheMethod: 'none',
				logger: ({ status, progress }: { status: string; progress: number }) => {
					if (status === 'recognizing text') listener.onprogress(progress);
				},
				// Without this, a failed start would never be heard of
				errorHandler: fail
			};
			tesseract.createWorker('eng', 1, options).then(done, fail);
		}
	);
	return { worker, listener };
}

/** Kept for a second photo, because starting takes longer than reading */
let reader: Promise<Reader> | null = null;

function cleanPicture({ data, width, height }: ImageData): Promise<Cleaned> {
	const worker = new Worker(new URL('./clean.worker.ts', import.meta.url), { type: 'module' });
	return new Promise<Cleaned>((done, fail) => {
		worker.onmessage = (event: MessageEvent<Cleaned>) => done(event.data);
		worker.onerror = () => fail(new Error('The picture could not be cleaned'));
		worker.postMessage({ rgba: data.buffer, width, height }, [data.buffer]);
	}).finally(() => worker.terminate());
}

/** The simplest kind of picture file: a short heading and then one byte per pixel */
const fileOf = ({ width, height, data }: Gray) =>
	new Blob([`P5\n${width} ${height}\n255\n`, data as Uint8ClampedArray<ArrayBuffer>]);

/** Reads the lines of a schedule in a picture. `onprogress` gets a share from 0 to 1. */
export async function readPhoto(
	picture: ImageData,
	onprogress: (share: number) => void
): Promise<Line[]> {
	reader ??= makeReader(onprogress);
	reader.catch(() => (reader = null));
	const [{ worker, listener }, cleaned] = await Promise.all([reader, cleanPicture(picture)]);
	listener.onprogress = onprogress;
	const words = await findWords(cleaned, async (part, mode) => {
		// Only the first and longest reading tells how far it is
		if (mode !== 'block') listener.onprogress = () => onprogress(1);
		await worker.setParameters({
			tessedit_pageseg_mode: { block: '6', loose: '11', line: '7' }[mode] as never,
			user_defined_dpi: '300'
		});
		const { data } = await worker.recognize(fileOf(part), {}, { text: false, blocks: true });
		return (data.blocks ?? []).flatMap((block) =>
			block.paragraphs.flatMap(({ lines }) =>
				lines.flatMap(({ words }) =>
					words.map(({ text, confidence, bbox }) => ({ text, confidence, ...bbox }))
				)
			)
		);
	});
	return weekFromWords(words, cleaned) ?? linesFromWords(words, cleaned);
}
