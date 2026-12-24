<script lang="ts">
	import { makePdf, makePng, type MadeFile, type PictureJob } from '#lib/export/files.ts';
	import type { PictureOptions } from '#lib/export/options.svelte.ts';
	import type { Place } from '#lib/export/place.ts';
	import { A4 } from '#lib/render/targets.ts';
	import type { ScheduleStore } from '#lib/schedule/types.ts';
	import FileCard, { type Progress } from './FileCard.svelte';
	import LinkCard from './LinkCard.svelte';

	interface Props {
		store: ScheduleStore;
		options: PictureOptions;
		place: Place;
		/** More classes are being added, so saving is not the next thing to do */
		adding: boolean;
	}
	let { store, options, place, adding }: Props = $props();
	const uid = $props.id();

	/** A file belongs to the job it was made for. Any change makes a new job, and drops the file. */
	type Made = { job: PictureJob; progress: Progress; picture?: string };

	function jobFor(target: PictureJob['target']): PictureJob | null {
		if (!store.confirmed) return null;
		const { meetings, colors, style, label } = store;
		return { meetings, colors, style, label, target };
	}
	const wallpaperJob = $derived(jobFor(options.wallpaper));
	const pageJob = $derived(jobFor(A4));

	let wallpaper = $state.raw<Made | null>(null);
	let page = $state.raw<Made | null>(null);
	const wallpaperNow = $derived(wallpaper?.job === wallpaperJob ? wallpaper : null);
	const pageNow = $derived(page?.job === pageJob ? page : null);

	/** Inside an app, files can't be downloaded, but a picture can be pressed and held */
	const toDataUrl = (file: File) =>
		new Promise<string>((done, fail) => {
			const reader = new FileReader();
			reader.onload = () => done(reader.result as string);
			reader.onerror = () => fail(reader.error);
			reader.readAsDataURL(file);
		});

	async function make(run: (job: PictureJob) => Promise<MadeFile>, job: PictureJob) {
		try {
			const made = await run(job);
			const picture = place.app ? await toDataUrl(made.file) : undefined;
			return { job, picture, progress: { state: 'ready' as const, ...made } };
		} catch (error) {
			console.warn('The file could not be made', error);
			return { job, progress: { state: 'failed' as const } };
		}
	}

	async function makeWallpaper(job: PictureJob) {
		wallpaper = { job, progress: { state: 'making' } };
		const made = await make(makePng, job);
		if (wallpaper?.job === job) wallpaper = made;
	}

	async function makePage() {
		const job = pageJob;
		if (!job) return;
		page = { job, progress: { state: 'making' } };
		const made = await make(makePdf, job);
		if (page?.job === job) page = made;
	}

	// Made ahead of the tap, because phones only open the share menu right after one
	$effect(() => {
		const job = wallpaperJob;
		if (!job) return;
		// Not for every letter of the title
		const timer = setTimeout(() => void makeWallpaper(job), 300);
		return () => clearTimeout(timer);
	});

	const fontOk = $derived(wallpaperNow?.progress.state !== 'ready' || wallpaperNow.progress.fontOk);
	const size = $derived(`${options.wallpaper.width} × ${options.wallpaper.height} pixels`);
</script>

{#if !store.confirmed}
	<p class="why" id="{uid}-why">
		{store.meetings.length
			? 'Confirm your classes in step 2 first.'
			: 'Add your classes in step 1 first.'}
	</p>
{/if}

<div class="files">
	{#if place.app}
		<div class="held">
			<h3>Phone wallpaper</h3>
			{#if wallpaperNow?.picture}
				<p>Press and hold the picture, then choose to save it.</p>
				{#if !fontOk}<p>The letters may look different from the preview.</p>{/if}
				<img src={wallpaperNow.picture} alt="Your finished wallpaper" />
			{:else if wallpaperNow?.progress.state === 'failed'}
				<p role="status">
					The picture could not be made. Check your connection, or reload the page.
				</p>
				<button
					type="button"
					class="d-btn"
					onclick={() => wallpaperJob && makeWallpaper(wallpaperJob)}
				>
					Try again
				</button>
			{:else if store.confirmed}
				<p role="status">Making your picture</p>
			{:else}
				<p>It will show here once your schedule is confirmed.</p>
			{/if}
		</div>
		<div class="held">
			<h3>A4 page to print</h3>
			<p>
				{place.app} can't save this one. Copy the link for classmates and open it in your own browser
				to make it there.
			</p>
		</div>
	{:else}
		<FileCard
			title="Phone wallpaper"
			detail="PNG picture, {size}"
			primary={!adding && options.paper === 'phone'}
			makeLabel="Download"
			os={place.os}
			locked={!store.confirmed}
			why="{uid}-why"
			progress={wallpaperNow?.progress ?? (store.confirmed ? { state: 'making' } : null)}
			onmake={() => wallpaperJob && makeWallpaper(wallpaperJob)}
		/>
		<FileCard
			title="A4 page to print"
			detail="PDF, one page on its side"
			primary={!adding && options.paper === 'a4'}
			makeLabel="Create PDF"
			os={place.os}
			locked={!store.confirmed}
			why="{uid}-why"
			progress={pageNow?.progress ?? null}
			onmake={makePage}
		/>
	{/if}
	<LinkCard {store} why="{uid}-why" />
</div>

<style>
	.why {
		margin-bottom: 16px;
		color: var(--text-muted);
	}

	.files {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 16.25rem), 1fr));
		gap: 16px;
	}

	.held {
		padding: 20px;
		border: 1px solid var(--card-border);
		border-radius: var(--radius-box);
		background: var(--card-bg);
		box-shadow: var(--shadow-card);
	}

	h3 {
		font-size: var(--text-body);
	}

	.held p {
		margin-top: 4px;
		color: var(--text-muted);
		font-size: var(--text-small);
	}

	.held button {
		margin-top: 16px;
	}

	/* The page must not get in the way of pressing and holding */
	img {
		display: block;
		width: 100%;
		max-width: 320px;
		height: auto;
		margin: 16px auto 0;
		border: 1px solid var(--line);
		border-radius: 12px;
		-webkit-touch-callout: default;
		user-select: auto;
	}
</style>
