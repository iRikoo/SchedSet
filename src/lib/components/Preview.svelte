<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { Paper, PictureOptions } from '#lib/export/options.svelte.ts';
	import { layout } from '#lib/render/layout.ts';
	import { createMeasure, loadScheduleFont } from '#lib/render/measure.ts';
	import ScheduleSvg from '#lib/render/ScheduleSvg.svelte';
	import { printColors, STYLES } from '#lib/render/styles.ts';
	import { A4, type ClockSpace } from '#lib/render/targets.ts';
	import type { Measure } from '#lib/render/types.ts';
	import { LIMITS } from '#lib/schedule/schema.ts';
	import type { ScheduleStore, StyleName } from '#lib/schedule/types.ts';
	import { isDrawable } from '#lib/schedule/validate.ts';
	import { isPaste, pasteIsCut } from './paste.ts';
	import Segmented from './Segmented.svelte';
	import TextSchedule from './TextSchedule.svelte';

	interface Props {
		store: ScheduleStore;
		options: PictureOptions;
		/** On a phone, saving is a long way below the picture */
		onsave: () => void;
	}
	let { store, options, onsave }: Props = $props();

	const styles: { value: StyleName; label: string }[] = [
		{ value: 'minimal', label: 'Minimal' },
		{ value: 'colorful', label: 'Colorful' },
		{ value: 'dark', label: 'Black' }
	];
	const papers: { value: Paper; label: string }[] = [
		{ value: 'phone', label: 'Wallpaper' },
		{ value: 'a4', label: 'A4 print' }
	];
	const clocks: { value: ClockSpace; label: string }[] = [
		{ value: 'none', label: 'None' },
		{ value: 'normal', label: 'Normal' },
		{ value: 'large', label: 'Large' }
	];
	const paper = $derived(options.paper);

	// Text is measured in the schedule's own font, so nothing is drawn until that has loaded
	let measure = $state.raw<Measure | null>(null);
	onMount(() => {
		const start = () => (measure = createMeasure());
		// Without the font the drawing still works, in the fallback one
		loadScheduleFont().then(start, start);
	});

	// The store trims the title, so the field keeps its own text or spaces would vanish while typing
	let title = $state('');
	$effect.pre(() => {
		const { label } = store;
		if (untrack(() => title.trim()) !== label) title = label;
	});

	const target = $derived(paper === 'phone' ? options.wallpaper : A4);
	const colors = $derived(paper === 'phone' ? STYLES[store.style] : printColors(store.style));
	const drawing = $derived(
		measure && layout(store.meetings, store.colors, target, measure, store.label)
	);
	/** Classes the picture has too little space for */
	const cut = $derived(
		new Set(
			[...(drawing?.boxes ?? []), ...(drawing?.noSetTime?.boxes ?? [])]
				.filter((box) => box.cut)
				.map((box) => box.meetingId)
		).size
	);
	let titleCut = $state(false);
	const hidden = $derived(store.meetings.filter((m) => !isDrawable(m) && !m.noSetTime).length);
</script>

<div class="controls">
	<Segmented
		legend="Style"
		name="style"
		options={styles}
		value={store.style}
		onpick={(style) => store.setStyle(style)}
	/>
	<Segmented
		legend="Save as"
		name="paper"
		options={papers}
		value={paper}
		onpick={(value) => (options.paper = value)}
	/>
	{#if paper === 'phone'}
		<Segmented
			legend="Phone type"
			name="phone"
			options={options.sizes}
			value={options.size}
			onpick={(value) => (options.size = value)}
		/>
	{/if}
	<label class="title">
		<span>Title (optional)</span>
		<input
			class="d-input"
			bind:value={title}
			maxlength={LIMITS.label}
			placeholder="1st Semester"
			autocomplete="off"
			onpaste={(event) => (titleCut = pasteIsCut(event))}
			oninput={(event) => {
				if (!isPaste(event)) titleCut = false;
				store.setLabel(title);
			}}
		/>
	</label>
	{#if paper === 'phone'}
		<details>
			<summary>More options</summary>
			<Segmented
				legend="Room for lock screen clock"
				name="clock"
				options={clocks}
				value={options.clock}
				onpick={(value) => (options.clock = value)}
			/>
		</details>
	{/if}
</div>

{#if store.confirmed}
	<button type="button" class="d-btn to-save" onclick={onsave}>Continue to save</button>
{/if}

{#snippet note(text: string)}
	<p class="note" role="status">
		<svg viewBox="0 0 20 20" width="20" height="20" fill="none" aria-hidden="true">
			<path d="M10 3 18 17H2Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
			<path d="M10 8v4m0 2.4v.1" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
		</svg>
		{text}
	</p>
{/snippet}

{#if titleCut}{@render note(`The title was cut to ${LIMITS.label} characters.`)}{/if}
{#if hidden > 0}
	{@render note(
		hidden === 1
			? '1 class is not shown yet. Check its day and time.'
			: `${hidden} classes are not shown yet. Check their days and times.`
	)}
{/if}
{#if cut > 0}
	{@render note(
		`${cut === 1 ? '1 class is' : `${cut} classes are`} too small here to show the time or the whole code. The list under the picture has everything.`
	)}
{/if}

<div class="stage">
	<div class={['frame', paper]} style:aspect-ratio="{target.width} / {target.height}">
		{#if drawing}
			<ScheduleSvg layout={drawing} {colors} label="Your class schedule. Also written as a list." />
		{/if}
		{#if paper === 'phone' && options.clock !== 'none'}
			<span class="clock" style:color={colors.muted} aria-hidden="true">9:41</span>
		{/if}
	</div>
</div>
{#if paper === 'phone'}
	<p class="hint">
		{options.clock === 'none'
			? 'The schedule fills the screen, so a lock screen clock would cover some of it.'
			: 'The top is kept clear for your lock screen clock.'}
	</p>
{:else if store.style === 'dark'}
	<p class="hint">Black prints on a light page to save ink.</p>
{/if}

{#if store.meetings.length > 0}
	<TextSchedule meetings={store.meetings} />
{/if}

<style>
	/* Two short choices share a row where they fit */
	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: 16px 12px;
		/* Segmented stacks its options by this width */
		container-type: inline-size;
	}

	.title {
		flex: 1 0 100%;
	}

	.title span {
		display: block;
		margin-bottom: 6px;
		color: var(--text-muted);
		font-size: var(--text-small);
	}

	details {
		flex: 1 0 100%;
	}

	summary {
		width: fit-content;
		padding-block: 10px;
		border-radius: 4px;
		color: var(--color-primary);
		font-size: var(--text-small);
		line-height: 1.5rem;
		cursor: pointer;
	}

	.title input {
		width: 100%;
		font-size: var(--font-size-min);
	}

	.title input::placeholder {
		color: var(--text-muted);
		opacity: 1;
	}

	.to-save {
		width: 100%;
		margin-top: 16px;
	}

	/* Saving is right beside the picture */
	@media (min-width: 900px) {
		.to-save {
			display: none;
		}
	}

	.note {
		display: flex;
		gap: 8px;
		margin-top: 16px;
		color: var(--warning-text);
		font-size: var(--text-small);
	}

	.note svg {
		flex: none;
		margin-top: 1px;
	}

	.stage {
		display: grid;
		place-items: center;
		margin-top: 32px;
	}

	.frame {
		position: relative;
		container-type: inline-size;
		width: 100%;
		overflow: hidden;
		box-shadow:
			0 0 0 1px var(--line),
			var(--shadow-card);
	}

	.phone {
		max-width: 304px;
		border-radius: 34px;
		box-shadow:
			0 0 0 7px var(--bezel),
			0 0 0 8px var(--line),
			var(--shadow-card);
	}

	.a4 {
		border-radius: 4px;
	}

	.frame :global(svg) {
		display: block;
		width: 100%;
		height: auto;
	}

	.clock {
		position: absolute;
		inset: 11% 0 auto;
		font-size: 24cqw;
		font-weight: 600;
		letter-spacing: -0.02em;
		line-height: 1;
		text-align: center;
		opacity: 0.35;
	}

	/* Two names for one movement, so that switching between the sizes plays it again */
	@media (prefers-reduced-motion: no-preference) {
		.phone {
			animation: settle-phone 260ms ease-out;
		}

		.a4 {
			animation: settle-a4 260ms ease-out;
		}

		.clock {
			transition: color 250ms ease-out;
		}

		.frame :global(svg :is(rect, text, g)) {
			transition:
				fill 250ms ease-out,
				stroke 250ms ease-out;
		}

		/* The blocks. Styled from here because the drawing itself is also saved as a file. */
		.frame :global(svg g > g:not([stroke])) {
			animation: pop 260ms ease-out;
			transform-box: fill-box;
			transform-origin: center;
		}
	}

	@keyframes settle-phone {
		from {
			opacity: 0;
			transform: scale(0.97);
		}
	}

	@keyframes settle-a4 {
		from {
			opacity: 0;
			transform: scale(0.97);
		}
	}

	@keyframes pop {
		from {
			opacity: 0;
			transform: scale(0.85);
		}
	}

	.hint {
		margin-top: 20px;
		color: var(--text-muted);
		font-size: var(--text-small);
		text-align: center;
	}
</style>
