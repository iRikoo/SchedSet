<script lang="ts">
	import { onMount } from 'svelte';
	import ClassList from '#lib/components/editor/ClassList.svelte';
	import InAppNotice from '#lib/components/InAppNotice.svelte';
	import Preview from '#lib/components/Preview.svelte';
	import SaveStep from '#lib/components/SaveStep.svelte';
	import StepHeading from '#lib/components/StepHeading.svelte';
	import { createPictureOptions, type PictureOptions } from '#lib/export/options.svelte.ts';
	import { readPlace, type Place } from '#lib/export/place.ts';
	import { goTo } from '#lib/motion.ts';
	import { browserStorage, PREVIOUS_KEY, STORAGE_KEY } from '#lib/schedule/storage.ts';
	import { createScheduleStore } from '#lib/schedule/store.svelte.ts';
	import type { ScheduleStore } from '#lib/schedule/types.ts';
	import { site } from '#lib/site.ts';

	// Starts after the page has loaded, because the saved schedule only exists on the device
	let tool = $state.raw<{ store: ScheduleStore; place: Place; options: PictureOptions } | null>(
		null
	);
	const store = $derived(tool?.store);
	onMount(() => {
		const place = readPlace(navigator.userAgent, navigator.maxTouchPoints);
		tool = {
			store: createScheduleStore(browserStorage()),
			place,
			options: createPictureOptions(place.os, screen, devicePixelRatio)
		};
	});

	/** More classes are being added, which goes before saving */
	let adding = $state(false);
	let styleHeading: HTMLElement | undefined = $state();
	let saveHeading: HTMLElement | undefined = $state();
	/** Side by side, the picture is already in view, so the next step is to save. As wide as in the styles. */
	function goOn() {
		goTo(matchMedia('(min-width: 900px)').matches ? saveHeading : styleHeading);
	}

	// Taller than most screens, so it scrolls until its end shows and stays there
	let screenHeight = $state(0);
	let previewHeight = $state(0);
	const previewTop = $derived(Math.min(100, screenHeight - previewHeight - 24));

	/** The page is open twice: take what the other tab saved, or the next save here would erase it */
	function onstorage(event: StorageEvent) {
		if (event.key === STORAGE_KEY || event.key === null) store?.syncFrom(event.newValue);
		if (event.key === PREVIOUS_KEY || event.key === null) store?.syncPrevious(event.newValue);
	}

	/** A page that was asleep, or that Back brought back, may have missed what another tab saved */
	function catchUp() {
		// When saving fails, what is on screen is newer than what is on the device
		if (document.hidden || !store?.savedOnDevice) return;
		const storage = browserStorage();
		if (!storage) return;
		store.syncFrom(storage.getItem(STORAGE_KEY));
		store.syncPrevious(storage.getItem(PREVIOUS_KEY));
	}
</script>

<svelte:window {onstorage} onpageshow={catchUp} bind:innerHeight={screenHeight} />
<svelte:document onvisibilitychange={catchUp} />

<svelte:head>
	<title>{site.title}</title>
	<meta name="description" content={site.description} />
	<link rel="canonical" href="{site.url}/" />

	<meta property="og:type" content="website" />
	<meta property="og:site_name" content={site.name} />
	<meta property="og:title" content={site.title} />
	<meta property="og:description" content={site.description} />
	<meta property="og:url" content="{site.url}/" />
	<meta property="og:image" content="{site.url}/og.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content="Messy schedule in. Clean one out." />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<main>
	<section class="hero">
		<h1><span>Messy schedule in.</span> <span>Clean one out.</span></h1>
		<p>Free, no sign-up. Your schedule stays in your browser.</p>
	</section>

	{#if tool}
		<InAppNotice place={tool.place} store={tool.store} />
	{/if}

	<div class="work">
		<div class="classes">
			{#if tool}
				<ClassList store={tool.store} inApp={!!tool.place.app} onnext={goOn} bind:adding />
			{:else}
				<StepHeading step={1} id="add" state="current">Add your classes</StepHeading>
				<div class="ghost list"></div>
			{/if}
		</div>
		<section
			class="preview"
			aria-labelledby="preview"
			bind:clientHeight={previewHeight}
			style:top="{previewTop}px"
		>
			<StepHeading step={3} id="preview" state="later" bind:el={styleHeading}>
				Choose the look
			</StepHeading>
			{#if tool}
				<Preview store={tool.store} options={tool.options} onsave={() => goTo(saveHeading)} />
			{:else}
				<div class="ghost picture"></div>
			{/if}
		</section>
		<section aria-labelledby="save">
			<StepHeading
				step={4}
				id="save"
				state={store?.confirmed && !adding ? 'current' : 'later'}
				bind:el={saveHeading}
			>
				Save or share
			</StepHeading>
			{#if tool}<SaveStep {...tool} {adding} />{/if}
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
		padding-block: clamp(32px, 5vw, 56px) clamp(28px, 4vw, 44px);
		text-align: center;
	}

	h1 {
		font-size: clamp(2.125rem, 5vw, 3.25rem);
		font-weight: 700;
		line-height: 1.05;
	}

	/* Break between the two sentences, not inside one */
	h1 span {
		display: inline-block;
	}

	.hero p {
		margin-top: 14px;
		color: var(--text-muted);
		font-size: clamp(var(--text-body), 2.2vw, var(--text-title-small));
		text-wrap: balance;
	}

	.work {
		display: grid;
		gap: 56px;
	}

	.work > * {
		min-width: 0;
	}

	/* Holds the place until the saved schedule has been read */
	.ghost {
		border-radius: var(--radius-box);
		background: var(--bg-elevated);
	}

	.list {
		height: 320px;
	}

	.picture {
		height: 560px;
	}

	/* The page arrives from top to bottom */
	@media (prefers-reduced-motion: no-preference) {
		.hero,
		.work > * {
			animation: rise 320ms ease-out backwards;
		}

		.work > :nth-child(1) {
			animation-delay: 50ms;
		}

		.work > :nth-child(2) {
			animation-delay: 100ms;
		}

		.work > :nth-child(3) {
			animation-delay: 150ms;
		}
	}

	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(16px);
		}
	}

	/* Side by side on a computer, with the preview in view while typing */
	@media (min-width: 900px) {
		.work {
			grid-template-columns: minmax(0, 1fr) minmax(0, 400px);
			grid-template-rows: auto 1fr;
			gap: 48px;
			align-items: start;
		}

		/* Beside both the classes and Save, so the picture stays in view through a long list */
		.preview {
			grid-area: 1 / 2 / span 2;
			position: sticky;
		}
	}
</style>
