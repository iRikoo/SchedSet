import { clean, grayOf } from './pixels.ts';

/** Cleaning looks at every pixel several times, so it stays away from the page */
self.onmessage = ({ data }: MessageEvent<{ rgba: ArrayBuffer; width: number; height: number }>) => {
	const cleaned = clean(grayOf(new Uint8ClampedArray(data.rgba), data.width, data.height));
	self.postMessage(cleaned, {
		transfer: [cleaned.data.buffer, cleaned.tone.data.buffer, cleaned.light.data.buffer]
	});
};
