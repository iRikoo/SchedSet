<script lang="ts">
	import { onMount } from 'svelte';
	import ClassList from '#lib/components/editor/ClassList.svelte';
	import ConfirmStep from '#lib/components/ConfirmStep.svelte';
	import InAppNotice from '#lib/components/InAppNotice.svelte';
	import Preview from '#lib/components/Preview.svelte';
	import SaveStep from '#lib/components/SaveStep.svelte';
	import SharedSchedule from '#lib/components/SharedSchedule.svelte';
	import { createPictureOptions, type PictureOptions } from '#lib/export/options.svelte.ts';
	import { readPlace, type Place } from '#lib/export/place.ts';
	import { holdPlaces } from '#lib/motion.ts';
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

	let saveHeading: HTMLElement | undefined = $state();
	function goToSave() {
		saveHeading?.focus({ preventScroll: true });
		saveHeading?.scrollIntoView();
	}

	let classesSection: HTMLElement | undefined = $state();
	let classesHeading: HTMLElement | undefined = $state();
	/** Someone who followed a link comes for the classes. Inside an app, the notice above goes first. */
	function goToClasses() {
		if (!tool?.place.app) classesHeading?.scrollIntoView();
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
		<section aria-labelledby="classes" bind:this={classesSection}>
			<div class="heading">
				<h2 id="classes" tabindex="-1" bind:this={classesHeading}>Your classes</h2>
				{#if store?.meetings.length}
					<p>{store.meetings.length === 1 ? '1 class' : `${store.meetings.length} classes`}</p>
				{/if}
			</div>
			{#if tool}
				<SharedSchedule
					store={tool.store}
					onshow={goToClasses}
					ondone={() => classesHeading?.focus({ preventScroll: true })}
					hold={() => holdPlaces(classesSection)}
				/>
				<ClassList store={tool.store} />
				<ConfirmStep store={tool.store} ongotosave={goToSave} />
			{:else}
				<div class="ghost list"></div>
			{/if}
		</section>
		<section
			class="preview"
			aria-labelledby="preview"
			bind:clientHeight={previewHeight}
			style:top="{previewTop}px"
		>
			<h2 id="preview">Preview</h2>
			{#if tool}
				<Preview store={tool.store} options={tool.options} />
			{:else}
				<div class="ghost picture"></div>
			{/if}
		</section>
		<section aria-labelledby="save">
			<h2 id="save" tabindex="-1" bind:this={saveHeading}>Save</h2>
			{#if tool}<SaveStep {...tool} />{/if}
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

	/* Not under the bar that stays at the top */
	#classes,
	#save {
		scroll-margin-top: 100px;
	}

	h2 {
		margin-bottom: 20px;
		font-size: 1.5rem;
	}

	.heading {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
	}

	.heading p {
		color: var(--text-muted);
		font-size: 0.9375rem;
		font-variant-numeric: tabular-nums;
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
		.work section {
			animation: rise 320ms ease-out backwards;
		}

		.work section:nth-child(1) {
			animation-delay: 50ms;
		}

		.work section:nth-child(2) {
			animation-delay: 100ms;
		}

		.work section:nth-child(3) {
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
