import fontUrl from '@fontsource-variable/archivo-narrow/files/archivo-narrow-latin-wght-normal.woff2?url';
import { flushSync, mount, unmount } from 'svelte';
import { FONT_FAMILY } from '#lib/render/measure.ts';
import ScheduleSvg from '#lib/render/ScheduleSvg.svelte';
import type { StyleColors } from '#lib/render/styles.ts';
import type { LayoutResult } from '#lib/render/types.ts';
import { cleanForXml } from './xml.ts';

const SVG = 'http://www.w3.org/2000/svg';

// A strip of test letters is added under the picture and left out of the file. Its width shows
// whether the drawing used the schedule's font, because phones may draw before that is ready.
const PROBE = 'mmWWiillñ 7:30 PM';
const PROBE_SIZE = 60;
const PROBE_WEIGHTS = [400, 700];
const PROBE_ROW = 110;
const PROBE_WIDTH = 900;
const STRIP = PROBE_ROW * PROBE_WEIGHTS.length;
const TRIES = 4;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let font: Promise<string> | undefined;

/**
 * The font as a data URL, to go inside the picture. Also given to the page itself: when the font
 * failed to load with the page, the text would be measured in a different one.
 */
export function loadFont(): Promise<string> {
	font ??= (async () => {
		const response = await fetch(fontUrl);
		if (!response.ok) throw new Error(`The font did not load (${response.status})`);
		const bytes = await response.arrayBuffer();
		const face = new FontFace(FONT_FAMILY, bytes, { weight: '400 700' });
		document.fonts.add(await face.load());
		const binary = Array.from(new Uint8Array(bytes), (byte) => String.fromCharCode(byte)).join('');
		return `data:font/woff2;base64,${btoa(binary)}`;
	})();
	// A failed download can be tried again
	font.catch(() => (font = undefined));
	return font;
}

/** The same drawing as the preview, as a file that needs nothing else */
function svgFile(layout: LayoutResult, colors: StyleColors, fontData: string): string {
	const holder = document.createElement('div');
	const drawing = mount(ScheduleSvg, { target: holder, props: { layout, colors, label: '' } });
	flushSync();
	const svg = holder.querySelector('svg')!;
	svg.setAttribute('height', String(layout.height + STRIP));
	svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height + STRIP}`);

	const style = document.createElementNS(SVG, 'style');
	style.textContent = `@font-face{font-family:'${FONT_FAMILY}';font-weight:400 700;src:url(${fontData}) format('woff2')}`;
	svg.prepend(style);
	PROBE_WEIGHTS.forEach((weight, i) => {
		const text = document.createElementNS(SVG, 'text');
		text.setAttribute('x', '20');
		text.setAttribute('y', String(layout.height + i * PROBE_ROW + 76));
		text.setAttribute('font-family', `'${FONT_FAMILY}', sans-serif`);
		text.setAttribute('font-size', String(PROBE_SIZE));
		text.setAttribute('font-weight', String(weight));
		text.textContent = PROBE;
		svg.append(text);
	});

	const file = new XMLSerializer().serializeToString(svg);
	void unmount(drawing);
	return cleanForXml(file);
}

function newCanvas(width: number, height: number) {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('This browser could not make a picture this large');
	return { canvas, context };
}

/** Phones keep a canvas in memory for a while unless it is emptied */
export function free(canvas: HTMLCanvasElement) {
	canvas.width = canvas.height = 0;
}

/** How wide the test letters come out in each weight */
function probeWidths(draw: (context: CanvasRenderingContext2D) => void): number[] {
	const { canvas, context } = newCanvas(PROBE_WIDTH, STRIP);
	context.fillStyle = '#fff';
	context.fillRect(0, 0, PROBE_WIDTH, STRIP);
	context.fillStyle = '#000';
	draw(context);
	const widths = PROBE_WEIGHTS.map((_, row) => {
		const { data } = context.getImageData(0, row * PROBE_ROW, PROBE_WIDTH, PROBE_ROW);
		let from = PROBE_WIDTH;
		let to = -1;
		for (let i = 0; i < data.length; i += 4) {
			if (data[i]! >= 128) continue;
			const x = (i / 4) % PROBE_WIDTH;
			from = Math.min(from, x);
			to = Math.max(to, x);
		}
		return to - from;
	});
	free(canvas);
	return widths;
}

async function usesFont(image: HTMLImageElement, top: number): Promise<boolean> {
	const wanted = probeWidths((context) => {
		PROBE_WEIGHTS.forEach((weight, i) => {
			context.font = `${weight} ${PROBE_SIZE}px '${FONT_FAMILY}', sans-serif`;
			context.fillText(PROBE, 20, i * PROBE_ROW + 76);
		});
	});
	for (let i = 0; i < TRIES; i++) {
		if (i) await wait(150 * i);
		const drawn = probeWidths((context) => context.drawImage(image, 0, -top));
		if (drawn.every((width, row) => Math.abs(width - wanted[row]!) <= 4)) return true;
	}
	return false;
}

/** Draws the schedule at its full size, or smaller for phones that run out of memory */
export async function drawPicture(
	layout: LayoutResult,
	colors: StyleColors,
	scale = 1
): Promise<{ canvas: HTMLCanvasElement; fontOk: boolean }> {
	const image = new Image();
	const loaded = new Promise((done, fail) => {
		image.onload = done;
		image.onerror = () => fail(new Error('The drawing did not load'));
	});
	// Not a blob URL: Safari then refuses to give the finished picture back
	image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgFile(layout, colors, await loadFont()))}`;
	await loaded;
	// Only a head start. Safari can refuse this for a picture that it then draws without trouble.
	await image.decode().catch(() => {});
	const fontOk = await usesFont(image, layout.height);

	const { canvas, context } = newCanvas(
		Math.round(layout.width * scale),
		Math.round(layout.height * scale)
	);
	context.fillStyle = colors.background;
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.drawImage(image, 0, 0, canvas.width, (layout.height + STRIP) * scale);
	return { canvas, fontOk };
}
