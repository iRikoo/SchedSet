/** One byte per pixel: 0 is black, 255 is white */
export interface Gray {
	width: number;
	height: number;
	data: Uint8ClampedArray;
}

export interface Cleaned extends Gray {
	/** Where the lines of a table were: heights of those across, and places of those down */
	across: number[];
	down: number[];
	/** For each line across, the parts of the picture it was seen in, from left to right */
	spans: Span[][];
	/** Every line across that was seen, also the short ones around a single block */
	strokes: Stroke[];
	/** The picture itself, turned the same way: what is colored, and where that ends */
	tone: Gray;
	/** Only what is lighter than the paper around it, such as white writing on a pale color */
	light: Gray;
}

export interface Stroke {
	y: number;
	x0: number;
	x1: number;
}

export type Span = readonly [from: number, to: number];

/** How the lines of writing lean: in the middle, and how much more at the bottom than at the top */
interface Lean {
	slope: number;
	fan: number;
}

export function grayOf(rgba: ArrayLike<number>, width: number, height: number): Gray {
	const data = new Uint8ClampedArray(width * height);
	for (let i = 0; i < data.length; i++) {
		const at = i * 4;
		data[i] = 0.299 * rgba[at]! + 0.587 * rgba[at + 1]! + 0.114 * rgba[at + 2]!;
	}
	return { width, height, data };
}

/** Below this, the paper may be a dark color with light writing on it, or white paper in the dark */
const DARK = 115;
/** Light writing is at least this much lighter than its paper */
const LIGHTER = 50;
/** Ink fainter than this is noise from the camera */
const FAINT = 24;

/** How uneven the calmest parts of a picture are. Paper is smooth, but a photo of a screen shows its dots. */
export function grainOf({ width, height, data }: Gray): number {
	const size = 16;
	const grains: number[] = [];
	for (let top = 0; top + size <= height; top += size * 2) {
		for (let left = 0; left + size <= width; left += size * 2) {
			let sum = 0;
			let squares = 0;
			for (let y = top; y < top + size; y++) {
				for (let x = left; x < left + size; x++) {
					const value = data[y * width + x]!;
					sum += value;
					squares += value * value;
				}
			}
			const count = size * size;
			grains.push(Math.sqrt(Math.max(0, squares / count - (sum / count) ** 2)));
		}
	}
	return grains.sort((a, b) => a - b)[Math.floor(grains.length * 0.4)] ?? 0;
}

/** Every pixel becomes the mean of itself and its neighbors, first along the rows and then down */
function blur({ width, height, data }: Gray): Gray {
	const half = new Uint8ClampedArray(data.length);
	const out = new Uint8ClampedArray(data.length);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const at = y * width + x;
			const before = x ? data[at - 1]! : data[at]!;
			const after = x < width - 1 ? data[at + 1]! : data[at]!;
			half[at] = (before + 2 * data[at]! + after) / 4;
		}
	}
	for (let i = 0; i < data.length; i++) {
		out[i] = ((half[i - width] ?? half[i]!) + 2 * half[i]! + (half[i + width] ?? half[i]!)) / 4;
	}
	return { width, height, data: out };
}

/** Rougher than this, the dots of a screen would be taken for ink */
const ROUGH = 5;

/** Blurs away the dots of a screen, and no more than that takes */
function soften(source: Gray): Gray {
	let picture = source;
	for (let i = 0; i < 12 && grainOf(picture) > ROUGH; i++) picture = blur(picture);
	return picture;
}

/** The brightness of the paper around every spot. The writing never covers most of it. */
function paperOf({ width, height, data }: Gray, size: number) {
	const across = Math.ceil(width / size);
	const down = Math.ceil(height / size);
	const counts = new Uint32Array(32);
	/** The most common brightness, and how much of the window is close to it */
	const common = (x0: number, y0: number, x1: number, y1: number) => {
		counts.fill(0);
		let all = 0;
		const [left, right] = [Math.max(0, x0), Math.min(width, x1)];
		for (let y = Math.max(0, y0); y < Math.min(height, y1); y += 3) {
			for (let x = left; x < right; x += 3, all++) counts[data[y * width + x]! >> 3]!++;
		}
		let best = 0;
		for (let i = 1; i < 32; i++) if (counts[i]! > counts[best]!) best = i;
		const near = counts[best]! + (counts[best - 1] ?? 0) + (counts[best + 1] ?? 0);
		return { value: best * 8 + 4, share: near / Math.max(1, all), inverted: isInverted(best, all) };
	};
	/** Whether the writing on this paper is lighter than the paper itself */
	const isInverted = (best: number, all: number) => {
		if (best * 8 + 4 >= DARK) return false;
		const few = all * 0.02;
		let [low, high] = [0, 31];
		for (let left = few; low < best && (left -= counts[low]!) > 0;) low++;
		for (let left = few; high > best && (left -= counts[high]!) > 0;) high--;
		return (high - best) * 8 > Math.max(LIGHTER, (best - low) * 8);
	};
	const tiles = new Float32Array(across * down);
	const inverted = new Uint8Array(across * down);
	for (let ty = 0; ty < down; ty++) {
		for (let tx = 0; tx < across; tx++) {
			const [x, y] = [tx * size, ty * size];
			// Low and wide, to see the dark band that a row of headings may stand on
			let paper = common(x - size, y, x + 2 * size, y + size);
			if (paper.share < 0.5) paper = common(x - 2 * size, y - 2 * size, x + 3 * size, y + 3 * size);
			tiles[ty * across + tx] = paper.value;
			inverted[ty * across + tx] = Number(paper.inverted);
		}
	}
	return { tiles, inverted, across, down };
}

/** Turns the strength of ink into black on white. The strongest becomes black, even in a pale photo. */
function blacken(out: Uint8ClampedArray, bend: number) {
	const strengths = new Uint32Array(256);
	for (const value of out) strengths[value]!++;
	let left = 0;
	for (let i = FAINT; i < 256; i++) left += strengths[i]!;
	left *= 0.1;
	let top = 255;
	while (top > 60 && (left -= strengths[top]!) > 0) top--;
	for (let i = 0; i < out.length; i++) {
		const share = (out[i]! - FAINT / 2) / (top - FAINT / 2);
		out[i] = share > 0 ? 255 - 255 * Math.min(1, share) ** bend : 255;
	}
}

/** The lightest or darkest value within `reach` of every pixel */
function extreme({ width, height, data }: Gray, reach: number, lightest: boolean): Gray {
	const size = 2 * reach + 1;
	let now: Uint8ClampedArray = data;
	let next: Uint8ClampedArray = new Uint8ClampedArray(data.length);
	for (const sideways of [true, false]) {
		// The best of 2 pixels, then of 4, and so on, always from here onward
		for (let have = 1; have < size;) {
			const by = Math.min(have, size - have);
			for (let y = 0; y < height; y++) {
				const row = y * width;
				const far = sideways ? 0 : y + by < height ? by * width : 0;
				for (let x = 0; x < width; x++) {
					const one = now[row + x]!;
					const other = now[row + far + (sideways && x + by < width ? x + by : x)]!;
					next[row + x] = one > other === lightest ? one : other;
				}
			}
			[now, next] = [next, now === data ? new Uint8ClampedArray(data.length) : now];
			have += by;
		}
		// Back to the middle
		const back = sideways ? 1 : width;
		for (let y = height - 1; y >= 0; y--) {
			for (let x = width - 1; x >= 0; x--) {
				const steps = Math.min(reach, sideways ? x : y);
				now[y * width + x] = now[y * width + x - steps * back]!;
			}
		}
	}
	return { width, height, data: now };
}

/** Smoother than this, a picture is a screenshot or a design. No camera sees paper so even. */
const EVEN = 0.7;

/**
 * Whether a picture was made by a computer: smooth, and most of it in a few exact colors. In a photo
 * the light changes from one side to the other.
 */
export function isDesign(picture: Gray): boolean {
	if (grainOf(picture) >= EVEN) return false;
	const counts = new Uint32Array(256);
	for (const value of picture.data) counts[value]!++;
	let share = 0;
	for (let i = 0; i < 4; i++) {
		const most = counts.indexOf(Math.max(...counts));
		for (let near = Math.max(0, most - 2); near <= Math.min(255, most + 2); near++) {
			share += counts[near]! / picture.data.length;
			counts[near] = 0;
		}
	}
	return share > 0.6;
}

/**
 * Black writing on white for a picture made by a computer. Its areas of color meet at sharp edges, so
 * only what is thin counts as writing, against the color of the area it stands on.
 */
function flattenDesign(source: Gray, bend: number): Gray {
	const { width, height, data } = source;
	const reach = Math.max(4, Math.round(Math.max(width, height) / 270));
	// Without anything thin and dark, and without anything thin and light
	const filled = extreme(extreme(source, reach, true), reach, false).data;
	const emptied = extreme(extreme(source, reach, false), reach, true).data;

	// The paper of a spot is the color of the nearest place without anything thin. Going over the edge
	// of an area counts as far, so that the narrow strip above a line of writing keeps its own color.
	const paper = new Uint8ClampedArray(data);
	const away = new Uint16Array(data.length);
	const thin = new Uint32Array(data.length);
	let count = 0;
	for (let y = 1; y < height - 1; y++) {
		for (let x = 1; x < width - 1; x++) {
			const i = y * width + x;
			if (filled[i]! - emptied[i]! <= 12) continue;
			away[i] = 60000;
			thin[count++] = i;
		}
	}
	const take = (i: number, from: number, steps: number) => {
		const step = Math.abs(data[i]! - data[from]!);
		const far = away[from]! + steps + (step > 8 ? step * 4 : 0);
		if (far >= away[i]!) return;
		away[i] = far;
		paper[i] = paper[from]!;
	};
	for (let round = 0; round < 4; round++) {
		for (let n = 0; n < count; n++) {
			const i = thin[n]!;
			take(i, i - 1, 2);
			take(i, i - width, 2);
			take(i, i - width - 1, 3);
			take(i, i - width + 1, 3);
		}
		for (let n = count - 1; n >= 0; n--) {
			const i = thin[n]!;
			take(i, i + 1, 2);
			take(i, i + width, 2);
			take(i, i + width + 1, 3);
			take(i, i + width - 1, 3);
		}
	}
	const out = new Uint8ClampedArray(data.length);
	for (let i = 0; i < data.length; i++) {
		const [value, own] = [data[i]!, paper[i]!];
		const darker = Math.min(own, filled[i]!) - value;
		const lighter = value - Math.max(own, emptied[i]!);
		// Near white there is no light writing
		out[i] = darker > 0 ? darker : own < 215 && lighter > 0 ? (lighter * 200) / (255 - own) : 0;
	}
	blacken(out, bend);
	return { width, height, data: out };
}

/**
 * Even black writing on white paper, whatever the shadows and the colors were. With `light`, only
 * writing that is lighter than its paper.
 */
function flatten(source: Gray, bend: number, light = false): Gray {
	const { width, height, data } = source;
	const size = Math.max(12, Math.round(Math.max(width, height) / 70));
	const { tiles: seen, inverted, across, down } = paperOf(source, size);
	// White letters can hide the band of color they stand on, but it goes on beside them
	const beside = (_: number, i: number) => {
		const x = i % across;
		return Math.min(...seen.subarray(i - Math.min(2, x), i + Math.min(2, across - 1 - x) + 1));
	};
	const tiles = light ? seen.map(beside) : seen;
	/** Shadows fade slowly, but dark and light paper meet at an edge */
	const fades = (a: number, b: number) =>
		inverted[a] === inverted[b] &&
		(tiles[a]! < DARK === tiles[b]! < DARK || Math.abs(tiles[a]! - tiles[b]!) < LIGHTER);
	const out = new Uint8ClampedArray(data.length);
	for (let y = 0; y < height; y++) {
		const ty = Math.floor(y / size);
		const below = Math.max(0, Math.min(down - 1, y % size < size / 2 ? ty - 1 : ty + 1));
		const fy = Math.abs((y % size) / size - 0.5);
		for (let x = 0; x < width; x++) {
			const tx = Math.floor(x / size);
			const next = Math.max(0, Math.min(across - 1, x % size < size / 2 ? tx - 1 : tx + 1));
			const fx = Math.abs((x % size) / size - 0.5);
			const at = ty * across + tx;
			const [side, over] = [ty * across + next, below * across + tx];
			const own = tiles[at]!;
			const paper =
				own +
				(fades(at, side) ? (tiles[side]! - own) * fx : 0) +
				(fades(at, over) ? (tiles[over]! - own) * fy : 0);
			const value = data[y * width + x]!;
			let ink = Math.max(0, inverted[at] || light ? value - paper : paper - value);
			// How far it goes from the color to white. Near white there is nothing to see.
			if (light) ink = paper > 225 ? 0 : (ink * 200) / (255 - paper);
			out[y * width + x] = Math.round(ink);
		}
	}
	blacken(out, bend);
	return { width, height, data: out };
}

/**
 * How the lines of writing lean. Seen from which tilt packs the ink into rows best. In a photo taken
 * from the side the lines spread like a fan.
 */
export function leanOf({ width, height, data }: Gray): Lean {
	const xs: number[] = [];
	const ys: number[] = [];
	const step = Math.max(2, Math.round(Math.sqrt((width * height) / 400_000)));
	for (let y = 0; y < height; y += step) {
		for (let x = 0; x < width; x += step) {
			if (data[y * width + x]! < 128) {
				xs.push(x - width / 2);
				ys.push(y - height / 2);
			}
		}
	}
	if (xs.length < 50) return { slope: 0, fan: 0 };
	const size = Math.max(2, step);
	const middle = Math.ceil((height + width) / 2 / size) + 1;
	const rows = new Uint32Array(2 * middle);
	const packed = (slope: number, fan: number) => {
		rows.fill(0);
		for (let i = 0; i < xs.length; i++) {
			const lean = slope + (fan * ys[i]!) / height;
			rows[middle + Math.floor((ys[i]! - lean * xs[i]!) / size)]!++;
		}
		let sum = 0;
		for (const count of rows) sum += count * count;
		return sum;
	};
	let best = { slope: 0, fan: 0, score: packed(0, 0) * 1.01 };
	const search = (reach: number, by: number, fans: readonly number[]) => {
		const { slope, fan } = best;
		for (const more of fans) {
			for (let i = -Math.round(reach / by); i <= Math.round(reach / by); i++) {
				const score = packed(slope + i * by, fan + more);
				if (score > best.score) best = { slope: slope + i * by, fan: fan + more, score };
			}
		}
	};
	search(0.26, 0.01, [0]);
	search(0.02, 0.005, [-0.08, -0.06, -0.04, -0.02, 0, 0.02, 0.04, 0.06, 0.08]);
	search(0.004, 0.002, [-0.01, 0, 0.01]);
	const { slope, fan } = best;
	return { slope: Math.abs(slope) < 0.003 ? 0 : slope, fan: Math.abs(fan) < 0.008 ? 0 : fan };
}

/** Turns the picture so that lines with this lean lie flat */
function level(source: Gray, { slope, fan }: Lean): Gray {
	if (!slope && !fan) return source;
	const angle = Math.atan(slope);
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const width = Math.ceil(source.width * cos + source.height * Math.abs(sin));
	const height = Math.ceil(source.height * cos + source.width * Math.abs(sin));
	const data = new Uint8ClampedArray(width * height).fill(255);
	const { width: w, height: h, data: from } = source;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const dx = x - width / 2;
			const flat = y - height / 2;
			const dy = flat + ((fan * flat) / h) * dx;
			const sx = dx * cos - dy * sin + w / 2;
			const sy = dx * sin + dy * cos + h / 2;
			const [x0, y0] = [Math.floor(sx), Math.floor(sy)];
			if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) continue;
			const [fx, fy] = [sx - x0, sy - y0];
			const at = y0 * w + x0;
			data[y * width + x] =
				(from[at]! * (1 - fx) + from[at + 1]! * fx) * (1 - fy) +
				(from[at + w]! * (1 - fx) + from[at + w + 1]! * fx) * fy;
		}
	}
	return { width, height, data };
}

/** Groups places that are close together, and gives the ends of each group that is long enough */
function gather(lengths: Uint32Array, near: number, least: number): Span[] {
	const found: Span[] = [];
	let from = -1;
	let last = -1;
	let sum = 0;
	for (let i = 0; i <= lengths.length; i++) {
		if (i < lengths.length && lengths[i]) {
			if (from < 0) from = i;
			last = i;
			sum += lengths[i]!;
		} else if (from >= 0 && (i === lengths.length || i - last > near)) {
			if (sum >= least) found.push([from, last]);
			from = -1;
			sum = 0;
		}
	}
	return found;
}

/**
 * Whitens the lines of a table and notes where they were. A line is long and thin. A stroke that runs
 * through a row of letters is long too, but has more ink above and below it.
 */
function dropLines({ width, height, data }: Gray): Omit<Cleaned, 'tone' | 'light'> {
	const marked = new Uint8Array(data.length);
	const thick = Math.max(4, Math.round(Math.max(width, height) / 300));
	const isInk = (i: number) => data[i]! < 222;

	const scan = (
		lanes: number,
		count: number,
		lane: number,
		step: number,
		least: number,
		isLine: (before: number, after: number, both: number) => boolean
	) => {
		const lengths = new Uint32Array(lanes);
		const runs: { lane: number; span: Span }[] = [];
		for (let n = 0; n < lanes; n++) {
			const start = n * lane;
			let from = -1;
			let last = -1;
			for (let i = 0; i <= count; i++) {
				if (i < count && isInk(start + i * step)) {
					if (from < 0) from = i;
					last = i;
					continue;
				}
				// A gap of a pixel or two does not end a line
				if (from < 0 || (i < count && i - last <= 2)) continue;
				if (last - from >= least) {
					const beside = { before: 0, after: 0, both: 0 };
					for (let k = from; k <= last; k += 2) {
						// Writing close to a line has paper between the two, but a letter goes on
						const [at, near] = [start + k * step, Math.ceil(thick / 2) * lane];
						const before = n >= thick && isInk(at - thick * lane) && isInk(at - near);
						const after = n + thick < lanes && isInk(at + thick * lane) && isInk(at + near);
						if (before) beside.before++;
						if (after) beside.after++;
						if (before && after) beside.both++;
					}
					const share = (count: number) => (count * 2) / (last - from);
					if (isLine(share(beside.before), share(beside.after), share(beside.both))) {
						for (let k = from; k <= last; k++) marked[start + k * step]! |= lane === 1 ? 2 : 1;
						lengths[n]! += last - from;
						runs.push({ lane: n, span: [from, last] });
					}
				}
				from = -1;
			}
		}
		return { lengths, runs };
	};
	const long = Math.max(width, height);
	// Longer than the strokes of the largest letters, such as those of a photo taken from close by
	const flat = scan(
		height,
		width,
		width,
		1,
		long / 16,
		(above, below, both) =>
			above + below - both < 0.3 ||
			// A label may stand right on its line. Then there is nothing on the other side.
			(Math.min(above, below) < 0.05 && Math.max(above, below) < 0.42)
	);
	// No letter is this tall. Writing may touch a line down on one side, and only a dark area has both.
	const upright = scan(width, height, 1, width, long / 14, (_left, _right, both) => both < 0.3);

	const out = data.slice();
	for (let i = 0; i < data.length; i++) {
		if (!marked[i]) continue;
		out[i] = 255;
		// The soft edges of the line go too, up to where the ink gets darker again
		for (const side of marked[i] === 1 ? [-width, width] : marked[i] === 2 ? [-1, 1] : []) {
			let last = data[i]!;
			for (let n = 1; n <= thick; n++) {
				const value = data[i + n * side];
				if (value === undefined || value < last || (value === last && value < 200)) break;
				out[i + n * side] = 255;
				last = value;
			}
		}
	}
	const strokes: Stroke[] = [];
	for (const { lane, span } of flat.runs) {
		const same = strokes.find(
			({ y, x0, x1 }) => lane - y <= thick * 2 && span[0] < x1 && x0 < span[1]
		);
		if (same) {
			same.x0 = Math.min(same.x0, span[0]);
			same.x1 = Math.max(same.x1, span[1]);
		} else strokes.push({ y: lane, x0: span[0], x1: span[1] });
	}
	const middle = ([from, to]: Span) => (from + to) / 2;
	const across = gather(flat.lengths, thick * 2, width * 0.25);
	return {
		width,
		height,
		data: out,
		strokes,
		across: across.map(middle),
		down: gather(upright.lengths, thick * 2, height * 0.3).map(middle),
		spans: across.map(([from, to]) =>
			flat.runs.filter(({ lane }) => from <= lane && lane <= to).map(({ span }) => span)
		)
	};
}

/** Takes out shapes that can't be letters: bits of lines, and the round corners of a frame */
export function dropShapes({ width, height, data }: Gray) {
	const seen = new Uint8Array(data.length);
	const shapes: { pixels: number[]; w: number; h: number }[] = [];
	for (let start = 0; start < data.length; start++) {
		if (seen[start] || data[start]! > 170) continue;
		seen[start] = 1;
		const pixels = [start];
		let [x0, x1, y0, y1] = [width, 0, height, 0];
		for (const i of pixels) {
			const x = i % width;
			const y = (i - x) / width;
			x0 = Math.min(x0, x);
			x1 = Math.max(x1, x);
			y0 = Math.min(y0, y);
			y1 = Math.max(y1, y);
			for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
				for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
					const next = ny * width + nx;
					if (seen[next] || data[next]! > 170) continue;
					seen[next] = 1;
					pixels.push(next);
				}
			}
		}
		shapes.push({ pixels, w: x1 - x0 + 1, h: y1 - y0 + 1 });
	}
	const heights = shapes.filter(({ w, h }) => h > 9 && w < h * 2).map(({ h }) => h);
	const letter = heights.sort((a, b) => a - b)[heights.length >> 1] ?? 0;
	for (const { pixels, w, h } of shapes) {
		const long = Math.max(w, h);
		const line = long > letter * 1.2 && Math.min(w, h) * 8 < long;
		const bow = long > letter * 1.3 && pixels.length < w * h * 0.17;
		if (!line && !bow && long < letter * 8) continue;
		for (const i of pixels) {
			const x = i % width;
			// With the pale edge around it
			for (const row of [i - width, i, i + width]) {
				if (row < 0 || row >= data.length) continue;
				for (let n = Math.max(0, x - 1); n <= Math.min(width - 1, x + 1); n++)
					data[row - x + n] = 255;
			}
		}
	}
}

/** A picture of writing, made easy to read: level, black on white, without shadows or table lines */
export function clean(source: Gray): Cleaned {
	const soft = soften(source);
	// Bent upward, or the dots of a blurry colon would be lost. Letters that were blurred here are
	// thick already.
	const design = soft === source && isDesign(source);
	const flat = design ? flattenDesign(soft, 0.75) : flatten(soft, soft === source ? 0.75 : 1);
	const lean = leanOf(flat);
	const page = dropLines(level(flat, lean));
	if (design) dropShapes(page);
	return {
		...page,
		tone: level(soft, lean),
		light: level(flatten(soft, 1, true), lean)
	};
}

export interface Box {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

/** Twice as large in both ways. Small letters are read better so. */
export function doubled({ width, height, data }: Gray): Gray {
	const out = new Uint8ClampedArray(width * height * 4);
	for (let y = 0; y < height * 2; y++) {
		const [top, fy] = [Math.min(y >> 1, height - 1) * width, (y & 1) / 2];
		const below = Math.min((y >> 1) + 1, height - 1) * width;
		for (let x = 0; x < width * 2; x++) {
			const [left, fx] = [x >> 1, (x & 1) / 2];
			const right = Math.min(left + 1, width - 1);
			out[y * width * 2 + x] =
				(data[top + left]! * (1 - fx) + data[top + right]! * fx) * (1 - fy) +
				(data[below + left]! * (1 - fx) + data[below + right]! * fx) * fy;
		}
	}
	return { width: width * 2, height: height * 2, data: out };
}

/** A part of a cleaned picture, with a white edge of this width around it. null when it is empty. */
export const EDGE = 14;
export function pieceOf({ width, height, data }: Gray, box: Box): Gray | null {
	const [x0, y0] = [Math.max(0, Math.round(box.x0)), Math.max(0, Math.round(box.y0))];
	const w = Math.min(width, Math.round(box.x1)) - x0;
	const h = Math.min(height, Math.round(box.y1)) - y0;
	if (w < 8 || h < 8) return null;
	const out = new Uint8ClampedArray((w + 2 * EDGE) * (h + 2 * EDGE)).fill(255);
	let ink = 0;
	for (let y = 0; y < h; y++) {
		const row = data.subarray((y0 + y) * width + x0, (y0 + y) * width + x0 + w);
		out.set(row, (y + EDGE) * (w + 2 * EDGE) + EDGE);
		for (const value of row) if (value < 110) ink++;
	}
	return ink < 40 ? null : { width: w + 2 * EDGE, height: h + 2 * EDGE, data: out };
}

/**
 * The shapes of ink in a box that have empty columns between them, from left to right. Each is as
 * small as its ink. A shape that the box cuts through is taken whole, because boxes are a bit off.
 */
export function glyphsIn({ width, height, data }: Gray, box: Box): Box[] {
	const [top, bottom] = [Math.max(0, Math.floor(box.y0)), Math.min(height, Math.ceil(box.y1))];
	const inked = (x: number) => {
		for (let y = top; y < bottom; y++) if (data[y * width + x]! < 110) return true;
		return false;
	};
	let left = Math.max(0, Math.floor(box.x0));
	let right = Math.min(width, Math.ceil(box.x1));
	while (left > 0 && left < width && inked(left) && inked(left - 1)) left--;
	while (right > 0 && right < width && inked(right - 1) && inked(right)) right++;
	const found: Box[] = [];
	let last: Box | null = null;
	for (let x = left; x < right; x++) {
		let [y0, y1] = [bottom, top];
		for (let y = top; y < bottom; y++) {
			if (data[y * width + x]! >= 110) continue;
			y0 = Math.min(y0, y);
			y1 = y + 1;
		}
		if (y0 >= y1) last = null;
		else if (last) {
			last.x1 = x + 1;
			last.y0 = Math.min(last.y0, y0);
			last.y1 = Math.max(last.y1, y1);
		} else found.push((last = { x0: x, y0, x1: x + 1, y1 }));
	}
	return found;
}

/**
 * Cuts out the writing in a part of a cleaned picture, with white around it. `stretch` pulls letters
 * apart that stand too close, and a `bend` above 1 makes them thinner. null when there is none.
 */
export function cutOut(
	{ width, height, data }: Gray,
	box: Box,
	stretch: number,
	bend: number
): Gray | null {
	const [left, top] = [Math.max(0, Math.floor(box.x0)), Math.max(0, Math.floor(box.y0))];
	const [right, bottom] = [Math.min(width, box.x1), Math.min(height, box.y1)];
	const ink = { x0: Infinity, y0: Infinity, x1: -1, y1: -1 };
	for (let y = top; y < bottom; y++) {
		for (let x = left; x < right; x++) {
			if (data[y * width + x]! >= 110) continue;
			ink.x0 = Math.min(ink.x0, x);
			ink.x1 = Math.max(ink.x1, x);
			ink.y0 = Math.min(ink.y0, y);
			ink.y1 = Math.max(ink.y1, y);
		}
	}
	if (ink.x1 - ink.x0 < 4 || ink.y1 - ink.y0 < 8) return null;
	const edge = EDGE;
	const w = Math.round((ink.x1 - ink.x0 + 1) * stretch) + 2 * edge;
	const h = ink.y1 - ink.y0 + 1 + 2 * edge;
	const out = new Uint8ClampedArray(w * h).fill(255);
	for (let y = edge; y < h - edge; y++) {
		const row = (ink.y0 + y - edge) * width;
		for (let x = edge; x < w - edge; x++) {
			const from = ink.x0 + (x - edge) / stretch;
			const x0 = Math.floor(from);
			const next = data[row + Math.min(x0 + 1, width - 1)]!;
			const value = data[row + x0]! * (1 - from + x0) + next * (from - x0);
			out[y * w + x] = 255 - 255 * ((255 - value) / 255) ** bend;
		}
	}
	return { width: w, height: h, data: out };
}
