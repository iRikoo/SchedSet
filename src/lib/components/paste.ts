/** Whether this paste goes over the field's maxlength, so the browser will cut it without a word */
export function pasteIsCut(event: ClipboardEvent & { currentTarget: HTMLInputElement }): boolean {
	const { value, selectionStart, selectionEnd, maxLength } = event.currentTarget;
	const pasted = event.clipboardData?.getData('text').replace(/[\r\n]/g, '').length ?? 0;
	const kept = value.length - ((selectionEnd ?? 0) - (selectionStart ?? 0));
	return maxLength > 0 && kept + pasted > maxLength;
}

export const isPaste = (event: Event) => (event as InputEvent).inputType === 'insertFromPaste';
