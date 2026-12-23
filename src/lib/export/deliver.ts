/** Whether this browser's share menu takes this file */
export function canShareFile(file: File): boolean {
	try {
		return !!navigator.share && !!navigator.canShare?.({ files: [file] });
	} catch {
		return false;
	}
}

/** Has to be called straight from a tap, or phones refuse to open the menu */
export async function shareFile(file: File): Promise<'shared' | 'cancelled' | 'failed'> {
	try {
		// The file alone. With text beside it, iPhones may leave out "Save Image".
		await navigator.share({ files: [file] });
		return 'shared';
	} catch (error) {
		// InvalidStateError: the menu is already open from an earlier tap
		const name = error instanceof Error || error instanceof DOMException ? error.name : '';
		return name === 'AbortError' || name === 'InvalidStateError' ? 'cancelled' : 'failed';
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
