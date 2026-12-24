<script lang="ts">
	import { browserLink, type Place } from '#lib/export/place.ts';
	import type { ScheduleStore } from '#lib/schedule/types.ts';
	import { encodeShare } from '#lib/share/link.ts';

	let { place, store }: { place: Place; store: ScheduleStore } = $props();

	const browser = $derived(place.os === 'ios' ? 'Safari' : 'your browser');
	const started = $derived(store.meetings.length > 0);
	// Only a schedule with nothing left to fix can go into a link
	const data = $derived(place.app && store.canConfirm ? encodeShare(store) : null);
	const link = $derived(browserLink(place.os, location.href, data));
</script>

{#if place.app}
	<aside aria-labelledby="in-app">
		<h2 id="in-app">You are inside {place.app}</h2>
		<p>
			{#if !started}
				Open this page in {browser} before you start. {place.app} can only save the wallpaper, not the
				PDF.
			{:else if !store.canConfirm && place.os !== 'other'}
				To move to {browser}, first finish what is marked on your classes. Then they can go with
				you.
			{:else if data && link}
				Open {browser} to save everything, including the PDF. Your classes go with you.
			{:else}
				Your classes will not move to {browser} by themselves. You can stay and save the wallpaper below,
				but not the PDF.
			{/if}
		</p>
		{#if link && (!started || data)}
			<button type="button" class="d-btn d-btn-primary" onclick={() => (location.href = link)}>
				Open in {browser}
			</button>
		{/if}
		{#if !started}
			<p class="steps">
				{link ? 'If the button does nothing, open' : 'Open'} the menu in the corner of this screen and
				choose the option to open the page in {browser}.
			</p>
		{:else if data}
			<p class="steps">
				{link ? 'If the button does nothing, confirm' : 'Or confirm'} your schedule, copy the link for
				classmates in step 4, and paste it in {browser}.
			</p>
		{/if}
	</aside>
{/if}

<style>
	aside {
		max-width: 35rem;
		margin: 0 auto 48px;
		padding: 20px;
		border-radius: var(--radius-box);
		background: var(--bg-elevated);
	}

	h2 {
		font-size: var(--text-body);
	}

	p {
		margin-top: 8px;
	}

	button {
		width: 100%;
		margin-top: 16px;
	}

	.steps {
		margin-top: 12px;
		color: var(--text-muted);
		font-size: var(--text-small);
	}
</style>
