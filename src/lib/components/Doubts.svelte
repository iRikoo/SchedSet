<script lang="ts">
	import { formatDays, formatRange } from '#lib/schedule/format.ts';
	import type { Meeting } from '#lib/schedule/types.ts';
	import type { DoubtGroup } from './editor/doubt-groups.ts';

	interface Props {
		groups: DoubtGroup[];
		onyes: (group: DoubtGroup) => void;
		oneach: (group: DoubtGroup) => void;
	}
	let { groups, onyes, oneach }: Props = $props();

	const about = (m: Meeting) =>
		[
			m.code || 'No code',
			m.days ? formatDays(m.days) : 'No days',
			m.start !== null && m.end !== null ? formatRange(m.start, m.end) : 'No time',
			m.room
		]
			.filter(Boolean)
			.join(' · ');
</script>

{#each groups as group (group.id)}
	<section class="arrive" aria-labelledby="ask-{group.id}">
		<h3 id="ask-{group.id}" tabindex="-1">
			<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				<path
					d="M8 1.8 15 14H1Z M8 6.2v3.6 M8 11.7v.1"
					fill="none"
					stroke="currentColor"
					stroke-width="1.5"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
			<span>{group.question}</span>
		</h3>
		<ul>
			{#each group.classes as m (m.id)}
				<li>{about(m)}</li>
			{/each}
		</ul>
		<div class="actions">
			<!-- Neither stands out, because yes is only right after a look at the list -->
			<button type="button" class="d-btn" onclick={() => onyes(group)}>{group.yes}</button>
			<button type="button" class="d-btn" onclick={() => oneach(group)}>Check one by one</button>
		</div>
	</section>
{/each}

<style>
	section {
		padding: 20px;
		border-radius: var(--radius-box);
		background: var(--bg-elevated);
	}

	h3 {
		display: flex;
		gap: 8px;
		font-size: 1rem;
		letter-spacing: 0;
		line-height: 1.4;
		text-wrap: wrap;
		border-radius: 4px;
		/* The heading of the step stays in view above it */
		scroll-margin-top: 160px;
	}

	h3 svg {
		flex: none;
		margin-top: 3px;
		color: var(--warning-text);
	}

	ul {
		margin-top: 8px;
		font-size: 0.9375rem;
		font-variant-numeric: tabular-nums;
		overflow-wrap: anywhere;
	}

	li {
		padding-block: 4px;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 12px;
	}

	/* A plain button has the color of this panel */
	section :global(.d-btn:not(.d-btn-primary, .d-btn-ghost)) {
		--d-btn-color: var(--bg-raised);
	}
</style>
