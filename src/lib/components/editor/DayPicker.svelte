<script lang="ts">
	import { DAY_NAMES, DAY_SHORT } from '#lib/schedule/format.ts';
	import type { Day } from '#lib/schedule/types.ts';

	interface Props {
		days: readonly Day[] | null;
		describedby?: string;
		onchange: (days: Day[] | null) => void;
	}
	let { days, describedby, onchange }: Props = $props();

	function toggle(day: Day) {
		const now = days ?? [];
		const next = now.includes(day) ? now.filter((d) => d !== day) : [...now, day].sort();
		onchange(next.length ? next : null);
	}
</script>

<fieldset aria-describedby={describedby}>
	<legend>Days</legend>
	<div class="box">
		<div class="days">
			{#each DAY_SHORT as short, i (short)}
				<button
					type="button"
					aria-label={DAY_NAMES[i]}
					aria-pressed={days?.includes(i as Day) ?? false}
					aria-describedby={describedby}
					onclick={() => toggle(i as Day)}
				>
					{short}
				</button>
			{/each}
		</div>
	</div>
</fieldset>

<style>
	fieldset {
		min-width: 0;
	}

	legend {
		margin-bottom: 6px;
		color: var(--text-muted);
		font-size: var(--text-small);
		font-weight: 500;
	}

	.box {
		container-type: inline-size;
	}

	/* Seven buttons of 44px don't fit a small phone in one row */
	.days {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 6px;
	}

	@container (min-width: 21.5rem) {
		.days {
			grid-template-columns: repeat(7, 1fr);
		}
	}

	/* With large text on a small phone, four day names don't fit either */
	@container (max-width: 9rem) {
		.days {
			grid-template-columns: repeat(3, 1fr);
		}
	}

	button {
		min-width: 44px;
		min-height: 44px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: var(--bg);
		color: var(--text);
		font-size: var(--text-small);
		font-weight: 500;
		cursor: pointer;
		transition:
			background-color 150ms ease-out,
			border-color 150ms ease-out;
	}

	/* Filled, so a picked day doesn't depend on hue */
	button[aria-pressed='true'] {
		border-color: var(--text);
		background: var(--text);
		color: var(--bg);
		font-weight: 600;
	}

	@media (prefers-reduced-motion: reduce) {
		button {
			transition: none;
		}
	}

	@media (forced-colors: active) {
		button[aria-pressed='true'] {
			border: 3px solid Highlight;
		}
	}
</style>
