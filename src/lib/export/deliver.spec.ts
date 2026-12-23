import { afterEach, describe, expect, it, vi } from 'vitest';
import { canShareFile, shareFile } from './deliver.ts';

const file = new File(['x'], 'schedule-wallpaper.png', { type: 'image/png' });
afterEach(() => vi.unstubAllGlobals());

describe('canShareFile', () => {
	it('is false without a share menu, or one that refuses files', () => {
		vi.stubGlobal('navigator', {});
		expect(canShareFile(file)).toBe(false);
		vi.stubGlobal('navigator', { share: () => {} });
		expect(canShareFile(file)).toBe(false);
		vi.stubGlobal('navigator', { share: () => {}, canShare: () => false });
		expect(canShareFile(file)).toBe(false);
	});

	it('is true when the menu takes the file', () => {
		vi.stubGlobal('navigator', { share: () => {}, canShare: () => true });
		expect(canShareFile(file)).toBe(true);
	});
});

describe('shareFile', () => {
	it('shares the file with no text beside it', async () => {
		const share = vi.fn(async () => {});
		vi.stubGlobal('navigator', { share });
		expect(await shareFile(file)).toBe('shared');
		expect(share).toHaveBeenCalledWith({ files: [file] });
	});

	it.each([
		['AbortError', 'cancelled'],
		['InvalidStateError', 'cancelled'],
		['NotAllowedError', 'failed']
	])('takes %s as %s', async (name, result) => {
		vi.stubGlobal('navigator', { share: () => Promise.reject(new DOMException('no', name)) });
		expect(await shareFile(file)).toBe(result);
	});
});
