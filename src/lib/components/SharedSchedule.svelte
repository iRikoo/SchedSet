<script lang="ts">
	import { flushSync, onMount } from 'svelte';
	import { contentKey } from '#lib/schedule/keys.ts';
	import type { ScheduleStore } from '#lib/schedule/types.ts';
	import { decodeShare, type Shared } from '#lib/share/link.ts';

	interface Props {
		store: ScheduleStore;
		/** Something was opened, or could not be, and the page should show this part */
		onshow: () => void;
		/** The button that had the focus is gone */
		ondone: () => void;
		/** Notes where the classes are, and returns what lets them move from there */
		hold: () => () => void;
	}
	let { store, onshow, ondone, hold }: Props = $props();
	const uid = $props.id();

	const texts = {
		opened:
			'This schedule came from a link. It is your own copy, so your changes stay with you and nobody else sees them.',
		same: 'That link had the same classes you already have, so nothing was changed.',
		damaged:
			'This link is damaged or was cut short, so nothing was opened. Ask for it again, and copy all of it.',
		newer: 'This link was made with a newer version of this page. Reload the page to open it.',
		restored: 'Your previous schedule is back.',
		swapped: 'Your previous schedule is back. The one you just had open is kept instead.',
		deleted: 'Your previous schedule was deleted. Undo brings it back.'
	};
	type Kind = keyof typeof texts;
	let shown = $state.raw<{ kind: Kind; ids: ReadonlySet<string> } | null>(null);
	/** What is shown, until Undo, deleting it all or a paste makes it untrue */
	const notice = $derived.by((): Kind | null => {
		if (!shown) return null;
		const { kind, ids } = shown;
		if (kind === 'damaged' || kind === 'newer') return kind;
		if (kind === 'deleted') return store.previous ? null : kind;
		return store.meetings.some((m) => ids.has(m.id)) ? kind : null;
	});
	const bad = $derived(notice === 'damaged' || notice === 'newer');

	let asked = $state.raw<Shared | null>(null);
	let dialog: HTMLDialogElement | undefined = $state();
	let message: HTMLElement | undefined = $state();

	const count = (n: number) => (n === 1 ? '1 class' : `${n} classes`);

	/** Takes the link out of the address, so a refresh keeps the student's changes */
	function clearAddress() {
		// Without storage a refresh would lose the schedule, and the link is the only way back to it
		if (!store.savedOnDevice || !location.hash) return;
		// The state is SvelteKit's own, so it is handed back as it was
		history.replaceState(history.state, '', location.pathname + location.search);
	}

	function show(kind: Kind) {
		shown = { kind, ids: new Set(store.meetings.map((m) => m.id)) };
		flushSync();
		onshow();
		message?.focus({ preventScroll: true });
	}

	function open(shared: Shared) {
		asked = null;
		const slide = hold();
		store.openShared(shared);
		clearAddress();
		show('opened');
		slide();
	}

	function readAddress() {
		const link = decodeShare(location.hash);
		if (link.state === 'none') return;
		asked = null;
		dialog?.close();
		if (link.state === 'bad') show(link.reason);
		else if (!store.meetings.length) open(link.shared);
		else if (contentKey(store.meetings) === contentKey(link.shared.meetings)) {
			clearAddress();
			show('same');
		} else {
			shown = null;
			asked = link.shared;
			dialog?.showModal();
		}
	}
	onMount(readAddress);

	/** Escape and "Keep mine" both end here. Opening has already emptied `asked`. */
	function onclose() {
		// The event comes late: by then a second link may have opened the question again
		if (!asked || dialog?.open) return;
		asked = null;
		clearAddress();
	}

	function openAsked() {
		const shared = asked;
		asked = null;
		dialog?.close();
		if (shared) open(shared);
	}

	function hide() {
		// A damaged link stays in the address until it has been seen, a newer one until the page is reloaded
		if (notice !== 'newer') clearAddress();
		shown = null;
		flushSync();
		ondone();
	}

	function restore() {
		const slide = hold();
		store.restorePrevious();
		clearAddress();
		show(store.previous ? 'swapped' : 'restored');
		slide();
	}

	function drop() {
		store.dropPrevious();
		show('deleted');
	}
</script>

<svelte:window onhashchange={readAddress} />

{#if notice}
	<div class="box arrive">
		<!-- Takes the focus, which also reads it out -->
		<p tabindex="-1" bind:this={message}>
			{#if bad}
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
			{/if}
			{texts[notice]}
		</p>
		<div class="actions">
			{#if notice === 'newer'}
				<button type="button" class="d-btn" onclick={() => location.reload()}>Reload</button>
			{/if}
			<button type="button" class="d-btn" onclick={hide}>OK</button>
		</div>
	</div>
{/if}

{#if store.previous}
	<div class="box arrive">
		<p>
			Your previous schedule is kept {store.savedOnDevice
				? 'on this device'
				: 'until you close this page'}: {count(store.previous.meetings.length)}{store.previous
				.label && `, ${store.previous.label}`}.
		</p>
		<div class="actions">
			<button type="button" class="d-btn" onclick={restore}>Restore my previous schedule</button>
			<button type="button" class="d-btn d-btn-ghost danger" onclick={drop}> Delete it </button>
		</div>
	</div>
{/if}

<dialog bind:this={dialog} {onclose} aria-labelledby="{uid}-title" aria-describedby="{uid}-text">
	<h3 id="{uid}-title">Open the shared schedule?</h3>
	<p id="{uid}-text">
		{#if asked}
			The link has {count(asked.meetings.length)}{asked.label && `, ${asked.label}`}. You already
			have {count(store.meetings.length)} here.
		{/if}
		{#if store.losesPrevious}
			Yours will be kept, and you can restore it. It takes the place of the older schedule that is
			kept now.
		{:else if store.previous}
			Those came from a link and were not changed, so they are not kept. Your previous schedule
			stays kept.
		{:else}
			Yours will be kept, and you can restore it.
		{/if}
	</p>
	<form method="dialog">
		<button class="d-btn">Keep mine</button>
		<button type="button" class="d-btn d-btn-primary" onclick={openAsked}>
			Open shared schedule
		</button>
	</form>
</dialog>

<style>
	.box {
		margin-bottom: 16px;
		padding: 20px;
		border-radius: var(--radius-box);
		background: var(--bg-elevated);
		overflow-wrap: anywhere;
	}

	.box p {
		border-radius: 4px;
	}

	svg {
		display: inline-block;
		margin-right: 4px;
		color: var(--warning-text);
		vertical-align: -2px;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin-top: 12px;
	}

	/* A plain button has the color of this panel */
	.box :global(.d-btn:not(.d-btn-ghost)) {
		--d-btn-color: var(--bg-raised);
	}

	dialog {
		width: min(26.25rem, calc(100% - 32px));
		margin: auto;
		padding: 24px;
		border: 1px solid var(--card-border);
		border-radius: var(--radius-box);
		background: var(--card-bg);
		box-shadow: var(--shadow-card);
		color: var(--text);
		overflow-wrap: anywhere;
	}

	dialog::backdrop {
		background: rgb(0 0 0 / 0.5);
	}

	dialog h3 {
		font-size: var(--text-title-small);
	}

	dialog p {
		margin-top: 8px;
		color: var(--text-muted);
	}

	form {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 12px;
		margin-top: 20px;
	}
</style>
