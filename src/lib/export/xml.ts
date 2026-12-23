/** Characters that XML does not allow. A single one of them stops the whole picture from loading. */
const NOT_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;

/** Text that is safe to put in an SVG file. Half an emoji, left by a length limit, becomes "�". */
export function cleanForXml(text: string): string {
	return text.toWellFormed().replace(NOT_XML, '');
}
