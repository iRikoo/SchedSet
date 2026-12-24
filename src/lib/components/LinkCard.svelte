<script lang="ts">
	import { flushSync } from 'svelte';
	import { canShareLink, copyText, shareLink } from '#lib/export/deliver.ts';
	import type { ScheduleStore } from '#lib/schedule/types.ts';
	import { encodeShare } from '#lib/share/link.ts';

	/** why: the id of the text that says why it is locked */
	let { store, why }: { store: ScheduleStore; why: string } = $props();
	const uid = $props.id();

	const data = $derived(store.confirmed ? encodeShare(store) : null);
	const link = $derived(data && `${location.origin}${location.pathname}#${data}`);
	const tooLong = $derived(store.confirmed && !data);

	/** What the last press did, for as long as the link stays the same */
	let result = $state.raw<{ link: string; text: string; byHand?: true } | null>(null);
	const now = $derived(result && result.link === link ? result : null);
	let box: HTMLInputElement | undefined = $state();

	function byHand(link: string, text: string) {
		result = { link, text, byHand: true };
		flushSync();
		box?.focus();
		box?.select();
	}

	async function copy() {
		if (!link) return;
		// Emptied first, or a second press would not be read out
		result = null;
		if (await copyText(link)) result = { link, text: 'Link copied. Paste it in your group chat.' };
		else byHand(link, 'This browser blocks copying. Select the whole link and copy it yourself.');
	}

	async function share() {
		if (!link) return;
		if ((await shareLink(link)) === 'failed')
			byHand(link, 'The share menu did not open. Copy the link instead.');
	}
</script>

<div class="card">
	<h3>Link for classmates</h3>
	<p class="detail" id="{uid}-who">
		Classmates open it as their own copy. Anyone with the link can see your classes, rooms and
		title.
	</p>
	<div class="actions">
		<button
			type="button"
			class="d-btn"
			disabled={!link}
			aria-describedby={tooLong ? `${uid}-message` : store.confirmed ? `${uid}-who` : why}
			onclick={copy}
		>
			Copy link
		</button>
		{#if link && canShareLink()}
			<button type="button" class="d-btn" aria-label="Share: Link for classmates" onclick={share}>
				Share
			</button>
		{/if}
	</div>
	<p class="message" id="{uid}-message" role="status">
		{#if tooLong}
			This schedule is too long for a link. Shorten some subject names and confirm again.
		{:else}
			{now?.text}
		{/if}
	</p>
	{#if now?.byHand}
		<input
			class="d-input"
			type="text"
			readonly
			value={now.link}
			aria-label="Link for classmates"
			bind:this={box}
			onfocus={(event) => event.currentTarget.select()}
		/>
	{/if}
</div>

<style>
	.card {
		grid-column: 1 / -1;
		padding: 20px;
		border: 1px solid var(--card-border);
		border-radius: var(--radius-box);
		background: var(--card-bg);
		box-shadow: var(--shadow-card);
		--d-btn-color: var(--btn-on-card);
	}

	h3 {
		font-size: var(--text-body);
	}

	.detail {
		margin-top: 4px;
		color: var(--text-muted);
		font-size: var(--text-small);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin-top: 16px;
	}

	.actions button {
		flex: 1 1 auto;
	}

	.message {
		margin-top: 12px;
		font-size: var(--text-small);
	}

	.message:empty {
		margin: 0;
	}

	input {
		width: 100%;
		margin-top: 12px;
		font-size: var(--font-size-min);
	}

	/* As wide as both files above it, where the buttons would be stretched too far */
	@media (min-width: 640px) {
		.actions button {
			flex: none;
		}
	}
</style>
