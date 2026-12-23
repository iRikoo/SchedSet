export interface Span {
	start: number;
	end: number;
}

export interface Place {
	/** Which side-by-side lane, from the left */
	lane: number;
	/** How many lanes it covers */
	wide: number;
	/** Lanes its group of overlapping classes is split into */
	lanes: number;
}

const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

/** Puts classes that overlap side by side, so none is ever covered */
export function arrange<T extends Span>(items: readonly T[]): (T & Place)[] {
	const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
	const placed: (T & Place)[] = [];
	let group: (T & Place)[] = [];
	let ends: number[] = [];
	let groupEnd = 0;

	const close = () => {
		for (const item of group) {
			item.lanes = ends.length;
			while (
				item.lane + item.wide < ends.length &&
				!group.some((other) => other.lane === item.lane + item.wide && overlaps(item, other))
			) {
				item.wide++;
			}
		}
		placed.push(...group);
		group = [];
		ends = [];
	};

	for (const item of sorted) {
		if (item.start >= groupEnd) close();
		let lane = ends.findIndex((end) => end <= item.start);
		if (lane < 0) lane = ends.length;
		ends[lane] = item.end;
		groupEnd = Math.max(groupEnd, item.end);
		group.push({ ...item, lane, wide: 1, lanes: 1 });
	}
	close();
	return placed;
}
