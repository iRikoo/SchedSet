<script lang="ts">
	import type { Issue, ScheduleStore } from '#lib/schedule/types.ts';
	import { issueText } from './editor/issue-text.ts';

	let { store, ongotosave }: { store: ScheduleStore; ongotosave: () => void } = $props();
	const uid = $props.id();

	const MOST = 5;
	let list: HTMLElement | undefined = $state();

	function describe(issue: Issue): string {
		const id = issue.ids[0];
		if (!id) {
			const count = store.unreadCount;
			return count === 1 ? '1 line was not read' : `${count} lines were not read`;
		}
		const index = store.meetings.findIndex((m) => m.id === id);
		return `${store.meetings[index]?.code || `Class ${index + 1}`}: ${issueText(issue, id, store.meetings)}`;
	}

	const blocking = $derived(store.issues.filter((issue) => issue.blocks).map(describe));
	const warnings = $derived(store.issues.filter((issue) => !issue.blocks).length);

	function confirm() {
		// Read here and not from the button: this press may be what finished the last field
		if (store.canConfirm) store.confirm();
		else list?.focus();
	}
</script>

{#if store.meetings.length > 0}
	<div class="confirm">
		{#if store.confirmed}
			<button type="button" class="d-btn d-btn-primary" onclick={ongotosave}>Go to save</button>
		{:else}
			<!-- Everything that comes and goes is below the button, so it never moves mid-press -->
			<button
				type="button"
				class="d-btn d-btn-primary"
				aria-disabled={!store.canConfirm}
				aria-describedby="{uid}-why"
				onclick={confirm}
			>
				Confirm schedule
			</button>
		{/if}
		<p id="{uid}-why" role="status">
			{#if store.confirmed}
				<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
					<path
						d="m3 8.5 3.2 3.2L13 4.8"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				</svg>
				Confirmed. Changing a class means confirming again.
			{:else if blocking.length}
				{blocking.length === 1 ? 'Fix this first, then confirm:' : 'Fix these first, then confirm:'}
			{:else if warnings}
				{warnings === 1
					? 'There is 1 warning on your classes. If it is right, you can confirm.'
					: `There are ${warnings} warnings on your classes. If they are right, you can confirm.`}
			{:else}
				Check the days and times, then confirm to save your schedule.
			{/if}
		</p>
		{#if blocking.length}
			<!-- Takes the focus when Confirm is pressed too early -->
			<ul bind:this={list} tabindex="-1" aria-label="What to fix">
				{#each blocking.slice(0, MOST) as text, i (i)}
					<li>{text}</li>
				{/each}
				{#if blocking.length > MOST}
					<li>And {blocking.length - MOST} more</li>
				{/if}
			</ul>
		{/if}
	</div>
{/if}

<style>
	.confirm {
		margin-top: 32px;
		padding-top: 24px;
		border-top: 1px solid var(--line);
	}

	button {
		width: 100%;
	}

	/* daisyUI makes it ignore presses, but this one answers with what to fix */
	button[aria-disabled='true'] {
		pointer-events: auto;
	}

	p,
	ul {
		margin-top: 12px;
		color: var(--text-muted);
		font-size: 0.9375rem;
	}

	p svg {
		display: inline-block;
		margin-right: 4px;
		color: var(--color-success);
		vertical-align: -2px;
	}

	ul {
		margin-top: 4px;
		padding-left: 20px;
		border-radius: 4px;
		list-style: disc;
		overflow-wrap: anywhere;
	}

	@media (min-width: 480px) {
		button {
			width: auto;
		}
	}
</style>
