<script lang="ts">
	import type { ScheduleStore, UnreadLine } from '#lib/schedule/types.ts';

	interface Props {
		store: ScheduleStore;
		full: boolean;
		onadd: (line: UnreadLine) => void;
		/** null for every line whose text is gone */
		ondismiss: (line: UnreadLine | null) => void;
	}
	let { store, full, onadd, ondismiss }: Props = $props();

	const reasons: Record<UnreadLine['reason'], string> = {
		'time-no-code': 'No subject code found',
		'code-no-time': 'No day or time found',
		'unknown-row': 'Has a time, but could not be read',
		'list-full': 'The list was full'
	};
	const lines = $derived(store.unreadLines);
	/** Lines from before a refresh. Only their number was kept. */
	const old = $derived(store.unreadCount - lines.length);
	const count = (n: number) => (n === 1 ? '1 line' : `${n} lines`);
</script>

{#if store.unreadCount > 0}
	<section class="arrive" aria-labelledby="unread">
		<h3 id="unread" tabindex="-1">
			{count(store.unreadCount)}
			{store.unreadCount === 1 ? 'was not read' : 'were not read'}
		</h3>
		{#if lines.length}
			<ul>
				{#each lines as line, i (line)}
					<li>
						<p class="text" id="unread-{i}">{line.text}</p>
						<p class="reason">{reasons[line.reason]}</p>
						<div class="actions">
							<button
								type="button"
								class="d-btn"
								disabled={full}
								aria-describedby="unread-{i}"
								onclick={() => onadd(line)}
							>
								Add as class
							</button>
							<button
								type="button"
								class="d-btn d-btn-ghost"
								aria-describedby="unread-{i}"
								onclick={() => ondismiss(line)}
							>
								Not a class
							</button>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
		{#if old > 0}
			<p class="old">
				{count(old)} from before the page was reloaded {old === 1 ? 'is' : 'are'} no longer here, because
				pasted text is not kept. Paste your schedule again, or dismiss {old === 1 ? 'it' : 'them'} if
				nothing is missing.
			</p>
			<button type="button" class="d-btn" onclick={() => ondismiss(null)}>Dismiss</button>
		{/if}
	</section>
{/if}

<style>
	section {
		padding: 20px;
		border-radius: var(--radius-box);
		background: var(--bg-elevated);
	}

	h3 {
		border-radius: 4px;
		font-size: var(--text-control);
		letter-spacing: 0;
		/* The heading of the step stays in view above it */
		scroll-margin-top: 10rem;
	}

	li {
		margin-top: 12px;
		padding-top: 12px;
		border-top: 1px solid var(--line);
	}

	/* A pasted line can be very long */
	.text {
		display: -webkit-box;
		overflow: hidden;
		overflow-wrap: anywhere;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 4;
		line-clamp: 4;
	}

	.reason,
	.old {
		margin-top: 2px;
		color: var(--text-muted);
		font-size: var(--text-small);
	}

	.old {
		margin-block: 12px;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin-top: 8px;
	}

	/* A plain button has the color of this panel */
	section :global(.d-btn:not(.d-btn-primary, .d-btn-ghost)) {
		--d-btn-color: var(--bg-raised);
	}
</style>
