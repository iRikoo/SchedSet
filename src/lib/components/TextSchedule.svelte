<script lang="ts">
	import { DAY_NAMES, formatRange } from '#lib/schedule/format.ts';
	import type { Day, Meeting } from '#lib/schedule/types.ts';
	import { isDrawable } from '#lib/schedule/validate.ts';

	let { meetings }: { meetings: readonly Meeting[] } = $props();

	const days = $derived(
		DAY_NAMES.map((name, day) => ({
			name,
			classes: meetings
				.filter((m) => isDrawable(m) && m.days!.includes(day as Day))
				.sort((a, b) => a.start! - b.start! || a.end! - b.end!)
		})).filter((day) => day.classes.length > 0)
	);
	const noSetTime = $derived(meetings.filter((m) => m.noSetTime));
	const types = { lec: 'Lecture', lab: 'Lab' };
</script>

{#snippet about(m: Meeting)}
	<strong>{m.code || 'No code'}</strong>
	{#if m.type}{types[m.type]}{/if}
	{#if m.name}<span class="more">{m.name}</span>{/if}
	{#if m.room}<span class="more">{m.room}</span>{/if}
{/snippet}

<details>
	<summary>Show as a list</summary>
	{#each days as day (day.name)}
		<h3>{day.name}</h3>
		<ul>
			{#each day.classes as m (m.id)}
				<li>
					<span class="time">{formatRange(m.start!, m.end!)}</span>
					<span>{@render about(m)}</span>
				</li>
			{/each}
		</ul>
	{/each}
	{#if noSetTime.length}
		<h3>No set time</h3>
		<ul>
			{#each noSetTime as m (m.id)}
				<li><span>{@render about(m)}</span></li>
			{/each}
		</ul>
	{/if}
</details>

<style>
	summary {
		display: flex;
		align-items: center;
		min-height: 44px;
		width: fit-content;
		border-radius: 4px;
		color: var(--color-primary);
		font-size: var(--text-small);
		cursor: pointer;
	}

	h3 {
		margin-block: 16px 4px;
		font-size: var(--text-control);
	}

	li {
		display: grid;
		gap: 0 16px;
		padding-block: 8px;
		border-top: 1px solid var(--line);
		font-size: var(--text-small);
		overflow-wrap: anywhere;
	}

	li:not(:has(.time)) {
		grid-template-columns: 1fr;
	}

	.time {
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}

	.more {
		display: block;
		color: var(--text-muted);
	}

	@media (min-width: 420px) {
		li {
			grid-template-columns: 11rem 1fr;
		}
	}
</style>
