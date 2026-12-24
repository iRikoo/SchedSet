<script lang="ts">
	import { formatRange, formatSpan } from '#lib/schedule/format.ts';
	import type { Meeting } from '#lib/schedule/types.ts';
	import type { DoubtGroup } from './editor/doubt-groups.ts';

	interface Props {
		groups: DoubtGroup[];
		onyes: (group: DoubtGroup) => void;
		oneach: (group: DoubtGroup) => void;
	}
	let { groups, onyes, oneach }: Props = $props();

	const daysOf = (m: Meeting) => (m.days ? formatSpan(m.days) : 'No days');
	const timeOf = (m: Meeting) =>
		m.start !== null && m.end !== null ? formatRange(m.start, m.end) : 'No time';

	/** What to compare. The room only matters when the question is about everything. */
	const parts = (m: Meeting, { kind }: DoubtGroup) => {
		const isPart = kind === 'missing-ampm' || kind === 'ambiguous-day';
		return [daysOf(m), timeOf(m), ...(isPart || !m.room ? [] : [m.room])];
	};
	/** How it stood in the schedule, to compare with how it was read */
	const written = (m: Meeting, { kind }: DoubtGroup) =>
		kind === 'pairing' ? '' : m.flags.find((f) => f.kind === kind && !f.confirmed)?.raw;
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
				{const raw = $derived(written(m, group))}
				<li>
					<strong>{m.code || 'No code'}</strong>
					<span class="read">
						{#each parts(m, group) as part, i (i)}{#if i}{' · '}{/if}<span>{part}</span>{/each}
					</span>
					{#if raw}<span class="raw">Written as “{raw}”</span>{/if}
				</li>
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
		font-size: var(--text-control);
		letter-spacing: 0;
		line-height: 1.4;
		text-wrap: wrap;
		overflow-wrap: anywhere;
		border-radius: 4px;
		/* The heading of the step stays in view above it */
		scroll-margin-top: 10rem;
	}

	h3 svg {
		flex: none;
		margin-top: 3px;
		color: var(--warning-text);
	}

	/* The codes stand in a column of their own */
	ul {
		display: grid;
		grid-template-columns: fit-content(40%) minmax(0, 1fr);
		column-gap: 14px;
		margin-top: 8px;
		font-variant-numeric: tabular-nums;
		overflow-wrap: anywhere;
	}

	li {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: baseline;
		padding-block: 10px;
	}

	li + li {
		border-top: 1px solid var(--line);
	}

	strong {
		font-weight: 600;
	}

	/* A line may end between two parts, but not in the middle of a time */
	.read span {
		display: inline-block;
	}

	.raw {
		grid-column: 2;
		color: var(--text-muted);
		font-size: var(--text-small);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin-top: 12px;
	}

	/* A plain button has the color of this panel */
	section :global(.d-btn:not(.d-btn-primary, .d-btn-ghost)) {
		--d-btn-color: var(--bg-raised);
	}
</style>
