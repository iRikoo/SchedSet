/** Whether this browser's share menu takes this file */
export function canShareFile(file: File): boolean {
	try {
		return !!navigator.share && !!navigator.canShare?.({ files: [file] });
	} catch {
		return false;
	}
}

/** Has to be called straight from a tap, or phones refuse to open the menu */
async function share(data: ShareData): Promise<'shared' | 'cancelled' | 'failed'> {
	try {
		await navigator.share(data);
		return 'shared';
	} catch (error) {
		// InvalidStateError: the menu is already open from an earlier tap
		const name = error instanceof Error || error instanceof DOMException ? error.name : '';
		return name === 'AbortError' || name === 'InvalidStateError' ? 'cancelled' : 'failed';
	}
}

// The file alone. With text beside it, iPhones may leave out "Save Image".
export const shareFile = (file: File) => share({ files: [file] });

export const canShareLink = () => typeof navigator.share === 'function';
export const shareLink = (url: string) => share({ url });

/** false when the browser does not allow it, which apps with their own browser often don't */
export async function copyText(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		return false;
	}
}

export function downloadFile(file: File): void {
	const url = URL.createObjectURL(file);
	const link = document.createElement('a');
	link.href = url;
	link.download = file.name;
	document.body.append(link);
	link.click();
	link.remove();
	// Slow phones may still be reading it well after the tap
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
