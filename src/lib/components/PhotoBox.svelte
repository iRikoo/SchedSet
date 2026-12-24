<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { CORNERS, moveCorner, turned, WHOLE, type Corner, type Crop } from '#lib/photo/crop.ts';
	import { LONGEST, readPhoto } from '#lib/photo/read.ts';
	import type { Line } from '#lib/reading/types.ts';

	interface Props {
		file: File;
		/** `picture` is an address for the part that was read */
		onread: (lines: Line[], picture: string) => void;
		oncancel: () => void;
	}
	let { file, onread, oncancel }: Props = $props();

	let source: ImageBitmap | null = $state.raw(null);
	let quarters = $state(0);
	let crop: Crop = $state.raw(WHOLE);
	let canvas: HTMLCanvasElement | undefined = $state();
	let frame: HTMLElement | undefined = $state();
	let title: HTMLElement | undefined = $state();
	let problem = $state('');
	/** null when nothing is being read */
	let progress: number | null = $state(null);
	let gone = false;

	/** Draws a part of the picture, turned, so that its longest side is at most `longest` */
	function draw(to: HTMLCanvasElement, part: Crop, longest: number, most = 1) {
		if (!source) return null;
		const sideways = quarters % 2 === 1;
		const [width, height] = sideways
			? [source.height, source.width]
			: [source.width, source.height];
		const [w, h] = [(part.right - part.left) * width, (part.bottom - part.top) * height];
		const scale = Math.min(most, longest / Math.max(w, h));
		to.width = Math.max(1, Math.round(w * scale));
		to.height = Math.max(1, Math.round(h * scale));
		const context = to.getContext('2d', { willReadFrequently: true });
		if (!context) return null;
		// A see-through picture is taken to be on white paper
		context.fillStyle = '#fff';
		context.fillRect(0, 0, to.width, to.height);
		context.imageSmoothingQuality = 'high';
		context.scale(scale, scale);
		context.translate(width / 2 - part.left * width, height / 2 - part.top * height);
		context.rotate((quarters * Math.PI) / 2);
		context.drawImage(source, -source.width / 2, -source.height / 2);
		return context;
	}

	onMount(() => {
		title?.focus();
		createImageBitmap(file).then(
			(bitmap) => {
				if (gone) bitmap.close();
				else source = bitmap;
			},
			() => (problem = 'This picture can’t be opened. Try a screenshot, a JPEG or a PNG.')
		);
		return () => {
			gone = true;
			source?.close();
		};
	});

	$effect(() => {
		if (canvas && source) draw(canvas, WHOLE, 1200);
	});

	function rotate() {
		quarters = (quarters + 1) % 4;
		crop = turned(crop);
	}

	let grabbed: { corner: Corner; x: number; y: number; crop: Crop } | null = null;

	function grab(event: PointerEvent, corner: Corner) {
		if (progress !== null) return;
		(event.currentTarget as Element).setPointerCapture(event.pointerId);
		grabbed = { corner, x: event.clientX, y: event.clientY, crop };
	}

	function drag(event: PointerEvent) {
		if (!grabbed || !frame) return;
		const { width, height } = frame.getBoundingClientRect();
		const { corner, x, y } = grabbed;
		crop = moveCorner(
			grabbed.crop,
			corner,
			(event.clientX - x) / width,
			(event.clientY - y) / height
		);
	}

	const STEPS: Record<string, [number, number]> = {
		ArrowLeft: [-1, 0],
		ArrowRight: [1, 0],
		ArrowUp: [0, -1],
		ArrowDown: [0, 1]
	};
	function press(event: KeyboardEvent, corner: Corner) {
		const step = STEPS[event.key];
		if (!step || progress !== null) return;
		event.preventDefault();
		const size = event.shiftKey ? 0.1 : 0.02;
		crop = moveCorner(crop, corner, step[0] * size, step[1] * size);
	}

	async function read() {
		if (!source || progress !== null) return;
		problem = '';
		progress = 0;
		await tick();
		try {
			const sheet = document.createElement('canvas');
			// A small screenshot is made bigger, because tiny letters are hard to read
			const context = draw(sheet, crop, LONGEST, 3);
			if (!context) throw new Error('No canvas');
			const picture = sheet.toDataURL('image/jpeg', 0.8);
			const pixels = context.getImageData(0, 0, sheet.width, sheet.height);
			const lines = await readPhoto(pixels, (share) => (progress = share));
			if (gone) return;
			if (lines.length) onread(lines, picture);
			else problem = 'No writing was found. Try a closer and sharper photo.';
		} catch {
			problem =
				'The photo could not be read. Check your connection and try again, or paste the text.';
		}
		progress = null;
	}

	const percent = (share: number) => `${share * 100}%`;
</script>

<div class="photo">
	<h3 tabindex="-1" bind:this={title}>Crop to your classes</h3>
	<p>
		Drag the corners to leave out everything else, such as your name or other sections. The photo
		stays on this device and is not kept.
	</p>

	{#if source}
		<div class="stage">
			<div class="frame" bind:this={frame}>
				<canvas bind:this={canvas} aria-hidden="true"></canvas>
				<div class="shade" aria-hidden="true">
					<div
						style:left={percent(crop.left)}
						style:top={percent(crop.top)}
						style:right={percent(1 - crop.right)}
						style:bottom={percent(1 - crop.bottom)}
					></div>
				</div>
				<div
					class="crop"
					style:left={percent(crop.left)}
					style:top={percent(crop.top)}
					style:right={percent(1 - crop.right)}
					style:bottom={percent(1 - crop.bottom)}
				>
					{#each CORNERS as corner (corner)}
						<button
							type="button"
							class="corner {corner}"
							aria-label="Move the {corner} corner with the arrow keys"
							disabled={progress !== null}
							onpointerdown={(event) => grab(event, corner)}
							onpointermove={drag}
							onpointerup={() => (grabbed = null)}
							onpointercancel={() => (grabbed = null)}
							onkeydown={(event) => press(event, corner)}
						></button>
					{/each}
				</div>
			</div>
		</div>
	{/if}

	<p class="problem" role="alert">{problem}</p>
	<div class="status" role="status">
		{#if progress !== null}
			<span>{progress > 0 ? 'Reading your photo' : 'Getting ready to read'}</span>
			<span class="track" aria-hidden="true"><span style:scale="{progress} 1"></span></span>
		{/if}
	</div>
	<div class="actions">
		<button
			type="button"
			class="d-btn d-btn-primary"
			disabled={!source || progress !== null}
			onclick={read}
		>
			Read photo
		</button>
		<button type="button" class="d-btn" disabled={!source || progress !== null} onclick={rotate}>
			Rotate
		</button>
		<button type="button" class="d-btn d-btn-ghost" onclick={oncancel}>Cancel</button>
	</div>
</div>

<style>
	h3 {
		font-size: var(--text-body);
		letter-spacing: 0;
	}

	p {
		margin-top: 4px;
		color: var(--text-muted);
		font-size: var(--text-small);
	}

	.stage {
		display: grid;
		place-items: center;
		margin-top: 12px;
		/* Room for the corners, which reach past the picture */
		padding: 12px;
		border-radius: var(--radius-box);
		background: var(--bg-elevated);
	}

	.frame {
		position: relative;
		line-height: 0;
	}

	canvas {
		max-width: 100%;
		max-height: min(60vh, 560px);
	}

	/* Darkens what is left out, and nothing outside the picture */
	.shade {
		position: absolute;
		inset: 0;
		overflow: hidden;
	}

	.shade div {
		position: absolute;
		box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.5);
	}

	.crop {
		position: absolute;
		outline: 2px solid #fff;
		box-shadow: 0 0 0 3px rgb(0 0 0 / 0.6);
		pointer-events: none;
	}

	.corner {
		position: absolute;
		width: 44px;
		height: 44px;
		pointer-events: auto;
		/* The page must not scroll while a corner is dragged */
		touch-action: none;
		cursor: nwse-resize;
	}

	.corner::before {
		content: '';
		position: absolute;
		inset: 11px;
		border: 2px solid rgb(0 0 0 / 0.6);
		border-radius: 50%;
		background: #fff;
	}

	.corner:focus-visible::before {
		outline: 3px solid var(--color-primary);
		outline-offset: 2px;
	}

	.corner.top {
		top: -22px;
	}

	.corner.bottom {
		bottom: -22px;
	}

	.corner.left {
		left: -22px;
	}

	.corner.right {
		right: -22px;
	}

	.corner.top.right,
	.corner.bottom.left {
		cursor: nesw-resize;
	}

	.problem {
		margin-top: 8px;
		color: var(--color-error);
	}

	.problem:empty {
		margin: 0;
	}

	.status:not(:empty) {
		margin-top: 12px;
		font-size: var(--text-small);
	}

	.track {
		display: block;
		height: 6px;
		margin-top: 8px;
		overflow: hidden;
		border-radius: 3px;
		background: var(--bg-elevated);
	}

	.track span {
		display: block;
		height: 100%;
		background: var(--color-primary);
		transform-origin: left;
		transition: scale 0.2s;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin-top: 12px;
	}
</style>
