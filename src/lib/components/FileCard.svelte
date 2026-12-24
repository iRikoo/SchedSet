<script lang="ts" module>
	export type Progress =
		{ state: 'making' } | { state: 'failed' } | { state: 'ready'; file: File; fontOk: boolean };
</script>

<script lang="ts">
	import { canShareFile, downloadFile, shareFile } from '#lib/export/deliver.ts';
	import type { Place } from '#lib/export/place.ts';

	interface Props {
		title: string;
		detail: string;
		/** The button's words before the file has been asked for */
		makeLabel: string;
		os: Place['os'];
		/** Not confirmed yet */
		locked: boolean;
		/** The one of the files that the preview shows */
		primary: boolean;
		/** The id of the text that says why it is locked */
		why: string;
		/** null: nobody has asked for this file yet */
		progress: Progress | null;
		onmake: () => void;
	}
	let { title, detail, makeLabel, os, locked, primary, why, progress, onmake }: Props = $props();

	const ready = $derived(progress?.state === 'ready' ? progress : null);
	const sharable = $derived(!!ready && canShareFile(ready.file));
	// On an iPhone the share menu is the way into Photos. Elsewhere a download is.
	const shareFirst = $derived(os === 'ios' && sharable);

	const label = $derived.by(() => {
		if (progress?.state === 'failed') return 'Try again';
		if (progress?.state === 'making') return 'Making it';
		if (!ready) return makeLabel;
		return shareFirst ? 'Save or share' : 'Download';
	});

	/** What the last press did, for as long as the same file is offered */
	let result = $state.raw<{ file: File; text: string } | null>(null);
	const message = $derived.by(() => {
		if (progress?.state === 'failed') {
			return 'The file could not be made. Check your connection, or reload the page.';
		}
		if (!ready) return '';
		if (result?.file === ready.file) return result.text;
		return ready.fontOk
			? ''
			: 'The letters may look different in this file. Check it after saving.';
	});

	function download(file: File) {
		downloadFile(file);
		const where = os === 'ios' ? 'Look for it in the Files app.' : 'Look in your downloads.';
		result = { file, text: `Download started. ${where}` };
	}

	async function share(file: File) {
		const outcome = await shareFile(file);
		if (outcome === 'failed') {
			result = { file, text: 'The share menu did not open. Use Download instead.' };
		}
	}

	function press() {
		if (progress?.state === 'making') return;
		if (!ready) onmake();
		else if (shareFirst) void share(ready.file);
		else download(ready.file);
	}
</script>

<div class="card">
	<h3>{title}</h3>
	<p class="detail">{detail}</p>
	<div class="actions">
		<!-- One button for the whole way, so the keyboard focus stays on it while the file is made -->
		<button
			type="button"
			class={['d-btn', primary && 'd-btn-primary']}
			disabled={locked}
			aria-disabled={progress?.state === 'making'}
			aria-describedby={locked ? why : undefined}
			aria-label="{label}: {title}"
			onclick={press}
		>
			{#if progress?.state === 'making'}
				<span class="spinner" aria-hidden="true"></span>
			{/if}
			{label}
		</button>
		{#if ready && shareFirst}
			<button
				type="button"
				class="d-btn"
				aria-label="Download: {title}"
				onclick={() => download(ready.file)}
			>
				Download
			</button>
		{:else if ready && sharable}
			<button
				type="button"
				class="d-btn"
				aria-label="Share: {title}"
				onclick={() => share(ready.file)}
			>
				Share
			</button>
		{/if}
	</div>
	<p class="message" role="status">{message}</p>
</div>

<style>
	.card {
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
</style>
