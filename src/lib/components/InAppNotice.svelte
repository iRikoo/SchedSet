<script lang="ts">
	import { browserLink, type Place } from '#lib/export/place.ts';

	let { place, started }: { place: Place; started: boolean } = $props();

	const browser = $derived(place.os === 'ios' ? 'Safari' : 'your browser');
	const link = $derived(browserLink(place.os, location.href));
</script>

{#if place.app}
	<aside aria-labelledby="in-app">
		<h2 id="in-app">You are inside {place.app}</h2>
		<p>
			{#if started}
				The classes you added here will not move to {browser}. You can stay and save the wallpaper
				below, but not the PDF.
			{:else}
				Open this page in {browser} before you start. {place.app} can only save the wallpaper, not the
				PDF.
			{/if}
		</p>
		{#if link}
			<button
				type="button"
				class={['d-btn', !started && 'd-btn-primary']}
				onclick={() => (location.href = link)}
			>
				Open in {browser}
			</button>
		{/if}
		<p class="steps">
			{link ? 'If the button does nothing, open' : 'Open'} the menu in the corner of this screen and choose
			the option to open the page in {browser}.
		</p>
	</aside>
{/if}

<style>
	aside {
		max-width: 560px;
		margin: 0 auto 48px;
		padding: 20px;
		border-radius: var(--radius-box);
		background: var(--bg-elevated);
	}

	h2 {
		font-size: 1.125rem;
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
		font-size: 0.875rem;
	}
</style>
