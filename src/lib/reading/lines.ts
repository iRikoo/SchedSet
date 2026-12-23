import type { Line } from './types.ts';

const line = (texts: string[], source: Line['source']): Line => ({
	cells: texts.map((text) => ({ text })),
	source
});

/** Plain text: cells are parted by tabs, or by two or more spaces, or not at all */
export function linesFromText(text: string): Line[] {
	return text.split(/\r\n?|\n|\u2028|\u2029/).flatMap((row) => {
		if (!row.trim()) return [];
		if (row.includes('\t')) return [line(row.split('\t'), 'tab')];
		return [line(row.trim().split(/[^\S\n]{2,}/), 'space')];
	});
}

const BLOCKS = new Set(
	'ADDRESS ARTICLE ASIDE BLOCKQUOTE DD DIV DL DT FIELDSET FOOTER FORM H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P PRE SECTION TABLE TBODY TFOOT THEAD TR UL CAPTION'.split(
		' '
	)
);
const SKIPPED = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'HEAD', 'TITLE', 'NOSCRIPT']);

/** The text of a page part, with a line break wherever the page has one */
function textOf(node: Node): string {
	if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\s+/g, ' ');
	const name = node.nodeName;
	if (SKIPPED.has(name)) return '';
	if (name === 'BR') return '\n';
	const inside = Array.from(node.childNodes, textOf).join('');
	return BLOCKS.has(name) ? `\n${inside}\n` : inside;
}

const cellText = (cell: Element) =>
	textOf(cell)
		.split('\n')
		.map((part) => part.trim())
		.filter(Boolean)
		.join('\n');

/**
 * A copied web table with its real cells. Gives nothing when there is no table, because the plain
 * text of the same copy is then the better one to read.
 *
 * The page is only parsed. DOMParser runs no scripts and loads nothing, and none of it is shown.
 */
export function linesFromHtml(html: string): Line[] {
	const page = new DOMParser().parseFromString(html, 'text/html');
	const lines: Line[] = [];
	let loose = '';
	let tables = 0;

	const flush = () => {
		lines.push(...linesFromText(loose));
		loose = '';
	};

	function readTable(table: HTMLTableElement) {
		// Cells that reach down into later rows leave an empty cell there, so columns stay in line
		const reach: number[] = [];
		for (const row of table.rows) {
			const texts: string[] = [];
			const skipCovered = () => {
				while ((reach[texts.length] ?? 0) > 0) {
					reach[texts.length]!--;
					texts.push('');
				}
			};
			for (const cell of row.cells) {
				skipCovered();
				const width = Math.min(Math.max(cell.colSpan, 1), 50);
				for (let i = 0; i < width; i++) {
					// A row span of 0 reaches to the end of the table
					reach[texts.length] = (cell.rowSpan || 1000) - 1;
					texts.push(i ? '' : cellText(cell));
				}
			}
			skipCovered();
			if (texts.length > 1) tables++;
			if (texts.some(Boolean)) lines.push(line(texts, 'html'));
		}
	}

	function walk(node: Node) {
		if (node instanceof HTMLTableElement) {
			// A table around other tables only arranges the page
			if (!node.querySelector('table')) {
				flush();
				readTable(node);
				return;
			}
		}
		if (node.nodeType === Node.TEXT_NODE || node.nodeName === 'BR' || SKIPPED.has(node.nodeName)) {
			loose += textOf(node);
			return;
		}
		const block = BLOCKS.has(node.nodeName) || /^T[DH]$/.test(node.nodeName);
		if (block) loose += '\n';
		node.childNodes.forEach(walk);
		if (block) loose += '\n';
	}

	walk(page.body);
	flush();
	return tables ? lines : [];
}
