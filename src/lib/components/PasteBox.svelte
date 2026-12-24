<script lang="ts">
	import { flushSync } from 'svelte';
	import { linesFromHtml, linesFromText } from '#lib/reading/lines.ts';
	import { parseSchedule } from '#lib/reading/parse.ts';
	import type { Line } from '#lib/reading/types.ts';
	import { LIMITS } from '#lib/schedule/schema.ts';
	import type { ParseResult, ScheduleStore } from '#lib/schedule/types.ts';
	import PhotoBox from './PhotoBox.svelte';

	interface Props {
		store: ScheduleStore;
		/** Notes where the classes are, and returns what lets them move from there */
		hold: () => () => void;
		/** Opened to add more to a list that already has classes */
		opened?: boolean;
	}
	let { store, hold, opened = $bindable(false) }: Props = $props();
	const uid = $props.id();

	/** Far more than any schedule. Past this, it is some other page. */
	const MOST = 100_000;

	const empty = $derived(store.meetings.length === 0);
	const open = $derived(empty || opened);

	let value = $state('');
	let message = $state('');
	let problem = $state('');
	let area: HTMLTextAreaElement | undefined = $state();
	let status: HTMLElement | undefined = $state();
	let dialog: HTMLDialogElement | undefined = $state();

	// A copied web table still knows its cells, which the text in the box does not show. They count
	// for as long as the box holds exactly what was pasted.
	let known: { text: string; lines: Line[] } = { text: '', lines: [] };
	/** The photo being cropped, and the part of the last one that was read, to compare with */
	let file: File | null = $state.raw(null);
	let picture = $state('');
	let fromPhoto = $state(false);

	let incoming: { before: string; lines: Line[] } | null = null;

	function onpaste(event: ClipboardEvent) {
		const html = event.clipboardData?.getData('text/html') ?? '';
		incoming = { before: value, lines: html.length < 20 * MOST ? linesFromHtml(html) : [] };
	}

	function oninput() {
		problem = message = '';
		fromPhoto = false;
		if (!value) known = { text: '', lines: [] };
		else if (incoming && incoming.before === known.text && value.startsWith(known.text)) {
			const added = value.slice(known.text.length);
			const lines = incoming.lines.length ? incoming.lines : linesFromText(added);
			known = { text: value, lines: [...known.lines, ...lines] };
		}
		incoming = null;
	}

	const read = (limit: number): ParseResult =>
		parseSchedule(value === known.text ? known.lines : linesFromText(value), limit);

	function start() {
		if (!value.trim()) {
			problem = 'Paste your schedule in the box first.';
			area?.focus();
			return;
		}
		if (value.length > MOST) {
			problem = 'That is too much text. Copy only your class list.';
			return;
		}
		const { meetings, leftovers, layout } = read(LIMITS.meetings);
		if (layout === 'grid') {
			problem = fromPhoto
				? 'This looks like a weekly grid, but its days and times could not be matched. Try a straight, sharp photo of the whole grid, or add the classes yourself.'
				: 'This looks like a weekly grid. Pasted as text, it loses its times. Use a photo or screenshot of it, or add the classes yourself.';
		} else if (!meetings.length && (fromPhoto || !leftovers.length)) {
			problem = fromPhoto
				? 'No classes were found in this photo. Try again with the corners closer to your class list, or fix the text below.'
				: 'No classes were found in this text. Nothing was changed.';
		} else if (empty && !store.unreadCount) finish('replace');
		else dialog?.showModal();
	}

	function finish(how: 'replace' | 'add') {
		dialog?.close();
		const space = how === 'add' ? LIMITS.meetings - store.meetings.length : LIMITS.meetings;
		const { meetings, leftovers } = read(space);
		const slide = hold();
		if (how === 'add') store.append(meetings, leftovers);
		else store.replaceAll(meetings, leftovers);

		const doubtful = meetings.filter((m) => m.flags.length).length;
		const classes = meetings.length === 1 ? '1 class' : `${meetings.length} classes`;
		message = `${classes} read.`;
		if (doubtful) message += ` ${doubtful} ${doubtful === 1 ? 'needs' : 'need'} a check.`;
		else if (meetings.length && !leftovers.length)
			message += ` Compare them with your ${fromPhoto ? 'photo' : 'school’s list'}.`;
		if (!fromPhoto) picture = '';
		fromPhoto = false;
		value = '';
		known = { text: '', lines: [] };
		opened = false;
		flushSync();
		status?.focus({ preventScroll: true });
		slide();
	}

	function pick(event: Event & { currentTarget: HTMLInputElement }) {
		file = event.currentTarget.files?.[0] ?? null;
		// So that the same photo can be picked again
		event.currentTarget.value = '';
		problem = message = '';
	}

	function closePhoto() {
		file = null;
		flushSync();
		area?.focus();
	}

	/** What the photo says goes into the box, so that it can be fixed when it can't be used as it is */
	function onphoto(lines: Line[], address: string) {
		file = null;
		value = lines
			.map(({ cells }) =>
				cells
					.map(({ text }) => text)
					.filter(Boolean)
					.join('  ')
			)
			.join('\n');
		known = { text: value, lines };
		picture = address;
		fromPhoto = true;
		flushSync();
		start();
	}

	function show() {
		opened = true;
		message = '';
		flushSync();
		area?.focus();
	}
</script>

<div class="paste">
	{#if open && file}
		<div class="box arrive">
			<PhotoBox {file} onread={onphoto} oncancel={closePhoto} />
		</div>
	{:else if open}
		<div class="box arrive">
			<label for="{uid}-text">Paste your schedule</label>
			<p id="{uid}-help">
				Copy the class list from your school’s site, then paste it here. It is read on this device,
				and the text is not kept.
			</p>
			<textarea
				id="{uid}-text"
				class="d-textarea"
				rows="5"
				bind:value
				bind:this={area}
				{onpaste}
				{oninput}
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				aria-describedby="{uid}-help {uid}-problem"
				aria-invalid={problem ? true : undefined}
				placeholder="IT 301  Networking  TTh  1:00-2:30 PM  R204"></textarea>
			<p class="problem" id="{uid}-problem" role="alert">{problem}</p>
			<div class="actions">
				<button type="button" class="d-btn d-btn-primary" onclick={start}> Find my classes </button>
				<label class="d-btn">
					Upload a photo
					<input type="file" accept="image/*" class="sr-only" onchange={pick} />
				</label>
				{#if !empty}
					<button type="button" class="d-btn d-btn-ghost" onclick={() => (opened = false)}>
						Cancel
					</button>
				{/if}
			</div>
		</div>
	{:else}
		<button type="button" class="d-btn" onclick={show}>Add from text or photo</button>
	{/if}
	<p class="message" role="status" tabindex="-1" bind:this={status}>{message}</p>
	{#if picture && !open}
		<details class="picture" open>
			<summary>Your photo</summary>
			<img src={picture} alt="Your schedule, as it was read" />
		</details>
	{/if}

	<dialog bind:this={dialog} aria-labelledby="{uid}-title" aria-describedby="{uid}-text2">
		<h3 id="{uid}-title">You already have classes</h3>
		<p id="{uid}-text2">Replace them with the pasted ones, or keep both? You can undo either.</p>
		<form method="dialog">
			<button class="d-btn d-btn-ghost">Cancel</button>
			<button type="button" class="d-btn" onclick={() => finish('add')}>Add to list</button>
			<button type="button" class="d-btn danger" onclick={() => finish('replace')}>
				Replace
			</button>
		</form>
	</dialog>
</div>

<style>
	.box {
		padding: 20px;
		border: 1px solid var(--card-border);
		border-radius: var(--radius-box);
		background: var(--card-bg);
		box-shadow: var(--shadow-card);
	}

	label:not(.d-btn) {
		font-size: var(--text-body);
		font-weight: 600;
	}

	.box p {
		margin-top: 4px;
		color: var(--text-muted);
		font-size: var(--text-small);
	}

	textarea {
		width: 100%;
		margin-top: 12px;
		font-size: var(--font-size-min);
	}

	textarea::placeholder {
		color: var(--text-muted);
		opacity: 1;
	}

	.box .problem {
		margin-top: 8px;
		color: var(--color-error);
	}

	.box .problem:empty {
		margin: 0;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin-top: 12px;
	}

	/* Even widths, also where they don't fit in one row */
	@media (max-width: 479px) {
		.actions > * {
			flex: 1 1 auto;
		}
	}

	label:has(:focus-visible) {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.picture {
		margin-top: 12px;
	}

	summary {
		padding-block: 10px;
		line-height: 1.5rem;
		cursor: pointer;
	}

	.picture img {
		max-width: 100%;
		max-height: 70vh;
		border: 1px solid var(--card-border);
		border-radius: 4px;
	}

	.message {
		margin-top: 12px;
		border-radius: 4px;
	}

	.message:empty {
		margin: 0;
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
