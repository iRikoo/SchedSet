<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		step: number;
		id: string;
		/** The current one stands out, and a finished one gets a check */
		state: 'done' | 'current' | 'later';
		el?: HTMLElement;
		children: Snippet;
		/** Small text at the end of the row */
		aside?: string;
	}
	let { step, id, state, el = $bindable(), children, aside }: Props = $props();
</script>

<div class="heading">
	<h2 {id} tabindex="-1" aria-current={state === 'current' ? 'step' : undefined} bind:this={el}>
		<span class={['number', state]}>
			{#if state === 'done'}
				<svg viewBox="0 0 16 16" width="16" height="16" role="img" aria-label="Step {step}, done">
					<path
						d="m3 8.5 3.2 3.2L13 4.8"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				</svg>
			{:else}
				{step}
			{/if}
		</span>
		{@render children()}
	</h2>
	{#if aside}<p>{aside}</p>{/if}
</div>

<style>
	.heading {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 20px;
		container-type: inline-size;
	}

	h2 {
		display: flex;
		align-items: center;
		gap: 12px;
		border-radius: 4px;
		font-size: clamp(var(--text-title-small), 6vw, var(--text-title));
		/* Not under the bar that stays at the top */
		scroll-margin-top: 100px;
	}

	.number {
		display: grid;
		flex: none;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border: 1px solid var(--line);
		border-radius: 999px;
		color: var(--text-muted);
		font-size: var(--text-control);
		letter-spacing: 0;
		line-height: 1;
	}

	.current {
		border-color: var(--text);
		background: var(--text);
		color: var(--bg);
	}

	.done {
		color: var(--color-success);
	}

	p {
		flex: none;
		color: var(--text-muted);
		font-size: var(--text-small);
		font-variant-numeric: tabular-nums;
	}

	/* With large text the small text may break, so the row stays on screen */
	@container (max-width: 14rem) {
		p {
			flex-shrink: 1;
		}
	}

	/* The heading needs all of a very narrow screen */
	@media (max-width: 359px) {
		p {
			display: none;
		}
	}

	@media (prefers-reduced-motion: no-preference) {
		.number {
			transition:
				background-color 200ms ease-out,
				border-color 200ms ease-out;
		}
	}
</style>
