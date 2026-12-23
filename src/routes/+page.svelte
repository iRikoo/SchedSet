<script lang="ts">
	import { onMount } from 'svelte';
	import ClassList from '#lib/components/editor/ClassList.svelte';
	import Preview from '#lib/components/Preview.svelte';
	import { browserStorage, STORAGE_KEY } from '#lib/schedule/storage.ts';
	import { createScheduleStore } from '#lib/schedule/store.svelte.ts';
	import type { ScheduleStore } from '#lib/schedule/types.ts';
	import { site } from '#lib/site.ts';

	// Starts after the page has loaded, because the saved schedule only exists on the device
	let store = $state.raw<ScheduleStore | null>(null);
	onMount(() => (store = createScheduleStore(browserStorage())));

	// Taller than most screens, so it scrolls until its end shows and stays there
	let screenHeight = $state(0);
	let previewHeight = $state(0);
	const previewTop = $derived(Math.min(100, screenHeight - previewHeight - 24));

	/** The page is open twice: take what the other tab saved, or the next save here would erase it */
	function onstorage(event: StorageEvent) {
		if (event.key === STORAGE_KEY || event.key === null) store?.syncFrom(event.newValue);
	}

	/** A page that was asleep, or that Back brought back, may have missed what another tab saved */
	function catchUp() {
		// When saving fails, what is on screen is newer than what is on the device
		if (document.hidden || !store?.savedOnDevice) return;
		const storage = browserStorage();
		if (storage) store.syncFrom(storage.getItem(STORAGE_KEY));
	}
</script>

<svelte:window {onstorage} onpageshow={catchUp} bind:innerHeight={screenHeight} />
<svelte:document onvisibilitychange={catchUp} />

<svelte:head>
	<title>{site.title}</title>
	<meta name="description" content={site.description} />
</svelte:head>

<main>
	<section class="hero">
		<h1><span>Messy schedule in.</span> <span>Clean one out.</span></h1>
		<p>Free, no sign-up. Your schedule stays in your browser.</p>
	</section>

	<div class="work">
		<section aria-labelledby="classes">
			<h2 id="classes">Your classes</h2>
			{#if store}<ClassList {store} />{/if}
		</section>
		<section
			class="preview"
			aria-labelledby="preview"
			bind:clientHeight={previewHeight}
			style:top="{previewTop}px"
		>
			<h2 id="preview">Preview</h2>
			{#if store}<Preview {store} />{/if}
		</section>
	</div>
</main>

<style>
	main {
		flex: 1;
		width: 100%;
		max-width: calc(var(--content-width) + 2 * var(--gutter));
		margin-inline: auto;
		padding: 0 var(--gutter) 96px;
	}

	.hero {
		padding-block: clamp(48px, 9vw, 96px) clamp(32px, 5vw, 56px);
		text-align: center;
	}

	h1 {
		font-size: clamp(2.25rem, 6vw, 3.75rem);
		font-weight: 700;
		line-height: 1.05;
	}

	/* Break between the two sentences, not inside one */
	h1 span {
		display: inline-block;
	}

	.hero p {
		margin-top: 20px;
		color: var(--text-muted);
		font-size: clamp(1.0625rem, 2.2vw, 1.25rem);
		text-wrap: balance;
	}

	.work {
		display: grid;
		gap: 56px;
	}

	.work section {
		min-width: 0;
	}

	h2 {
		margin-bottom: 20px;
		font-size: 1.5rem;
	}

	/* Side by side on a computer, with the preview in view while typing */
	@media (min-width: 900px) {
		.work {
			grid-template-columns: minmax(0, 1fr) minmax(0, 400px);
			gap: 48px;
			align-items: start;
		}

		.preview {
			position: sticky;
		}
	}
</style>
