<script lang="ts">
	import { untrack } from 'svelte';
	import type { Issue, ScheduleStore } from '#lib/schedule/types.ts';
	import { issueText } from './editor/issue-text.ts';
	import { press } from './editor/press.svelte.ts';

	interface Props {
		store: ScheduleStore;
		/** Nothing else on the page is the next thing to do */
		primary: boolean;
		/** Goes to where this can be fixed, or to the first thing to fix */
		onfix: (issue?: Issue) => void;
		/** Goes to the next step */
		onnext: () => void;
	}
	let { store, primary, onfix, onnext }: Props = $props();
	const uid = $props.id();

	const MOST = 5;

	function describe(issue: Issue): string {
		const id = issue.ids[0];
		if (!id) {
			const count = store.unreadCount;
			return count === 1 ? '1 line was not read' : `${count} lines were not read`;
		}
		const index = store.meetings.findIndex((m) => m.id === id);
		return `${store.meetings[index]?.code || `Class ${index + 1}`}: ${issueText(issue, id, store.meetings)}`;
	}

	const now = $derived.by(() => {
		const all = store.issues.map((issue) => ({ issue, text: describe(issue) }));
		// In the order of the page, where the lines that were not read come first
		const blocking = all
			.filter(({ issue }) => issue.blocks)
			.sort((a, b) => Number(a.issue.ids.length > 0) - Number(b.issue.ids.length > 0));
		const warnings = all.filter(({ issue }) => !issue.blocks);
		const says = store.confirmed ? 'continue' : blocking.length ? 'fix' : 'confirm';
		return { says, blocking, warnings };
	});

	// Kept still during a press, which may itself save the field that was being typed in. Otherwise
	// the button would change its meaning, or an item would move away, under the finger.
	let shown = $state.raw(untrack(() => now));
	$effect.pre(() => {
		if (!press.down) shown = now;
	});
	/** What was shown when the press began. On a phone the click comes late, after `shown` has moved on. */
	let pressed: typeof shown | null = null;

	const list = (issues: typeof shown.warnings) => issues.map(({ text }) => text).join();

	function go(event: MouseEvent) {
		// The keyboard presses without a pointer
		const seen = (event.detail && pressed) || shown;
		pressed = null;
		if (now.blocking.length) onfix();
		else if (store.confirmed) onnext();
		// Only a press on the word "Confirm" confirms, and only what could be seen then. After any
		// other press the button now says "Confirm", and waits for the next one.
		else if (seen.says === 'confirm' && list(seen.warnings) === list(now.warnings)) {
			store.confirm();
			onnext();
		}
	}
</script>

<div class="confirm">
	<!-- Everything that comes and goes is below the button, so it never moves mid-press -->
	<button
		type="button"
		data-next
		class={['d-btn', primary && shown.says !== 'continue' && 'd-btn-primary']}
		aria-describedby="{uid}-why"
		onpointerdown={() => (pressed = shown)}
		onclick={go}
	>
		{#if shown.says === 'continue'}
			Continue
		{:else if shown.says === 'fix'}
			{shown.blocking.length === 1
				? '1 thing left to check'
				: `${shown.blocking.length} things left to check`}
		{:else}
			Confirm and continue
		{/if}
	</button>
	<p id="{uid}-why" role="status">
		{#if shown.says === 'continue'}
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
		{:else if shown.says === 'fix'}
			Pick one to go to it:
		{:else if shown.warnings.length}
			{shown.warnings.length === 1
				? 'There is 1 warning on your classes. If it is right, you can confirm.'
				: `There are ${shown.warnings.length} warnings on your classes. If they are right, you can confirm.`}
		{:else}
			Check the days and times against your school’s list first.
		{/if}
	</p>
	{#if shown.blocking.length}
		<ul aria-label="What to fix">
			{#each shown.blocking.slice(0, MOST) as { issue, text }, i (i)}
				<li>
					<button type="button" onclick={() => onfix(issue)}>
						<span>{text}</span>
						<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
							<path
								d="m6 4 4 4-4 4"
								fill="none"
								stroke="currentColor"
								stroke-width="1.75"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					</button>
				</li>
			{/each}
			{#if shown.blocking.length > MOST}
				<li class="more">And {shown.blocking.length - MOST} more</li>
			{/if}
		</ul>
	{/if}
</div>

<style>
	.confirm {
		margin-top: 16px;
		padding-top: 24px;
		border-top: 1px solid var(--line);
	}

	.d-btn {
		width: 100%;
	}

	p {
		margin-top: 12px;
		color: var(--text-muted);
		font-size: var(--text-small);
	}

	p svg {
		display: inline-block;
		margin-right: 4px;
		color: var(--color-success);
		vertical-align: -2px;
	}

	ul {
		margin-top: 4px;
		font-size: var(--text-small);
		overflow-wrap: anywhere;
	}

	li + li {
		border-top: 1px solid var(--line);
	}

	li button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		min-height: 44px;
		padding-block: 8px;
		border-radius: 4px;
		text-align: left;
		cursor: pointer;
	}

	li span {
		min-width: 0;
	}

	li svg {
		flex: none;
		color: var(--text-muted);
	}

	li button:hover svg {
		color: var(--text);
	}

	.more {
		padding-block: 10px;
		color: var(--text-muted);
	}

	@media (min-width: 480px) {
		.d-btn {
			width: auto;
		}
	}
</style>
