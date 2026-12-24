<script lang="ts">
	import { flushSync, onMount } from 'svelte';
	import { goTo, holdHeights, holdPlaces } from '#lib/motion.ts';
	import { STYLES } from '#lib/render/styles.ts';
	import { subjectKey } from '#lib/schedule/keys.ts';
	import { LIMITS } from '#lib/schedule/schema.ts';
	import type {
		Field,
		Issue,
		Meeting,
		ReadFlag,
		ScheduleStore,
		UnreadLine
	} from '#lib/schedule/types.ts';
	import ConfirmStep from '../ConfirmStep.svelte';
	import Doubts from '../Doubts.svelte';
	import PasteBox from '../PasteBox.svelte';
	import SharedSchedule from '../SharedSchedule.svelte';
	import StepHeading from '../StepHeading.svelte';
	import UnreadLines from '../UnreadLines.svelte';
	import ClassCard, { type Warning } from './ClassCard.svelte';
	import { doubtKey, groupDoubts, type DoubtGroup } from './doubt-groups.ts';
	import { doubtOf } from './doubt-text.ts';
	import { issueText } from './issue-text.ts';
	import { watchPress } from './press.svelte.ts';

	interface Props {
		store: ScheduleStore;
		/** Inside another app, whose notice at the top of the page goes first */
		inApp: boolean;
		/** The classes are confirmed: on to the next step */
		onnext: () => void;
		/** The paste box is open again, to add more to the list */
		adding?: boolean;
	}
	let { store, inApp, onnext, adding = $bindable(false) }: Props = $props();

	let openId = $state<string | null>(null);
	let freshId = $state<string | null>(null);
	let list: HTMLElement | undefined = $state();
	let addButton: HTMLButtonElement | undefined = $state();
	let checkHeading: HTMLElement | undefined = $state();
	let dialog: HTMLDialogElement | undefined = $state();

	onMount(watchPress);

	const empty = $derived(store.meetings.length === 0);
	$effect.pre(() => {
		// The box is always open for an empty list, and closes with its first class
		if (empty) adding = false;
	});
	const count = $derived(
		store.meetings.length === 1 ? '1 class' : `${store.meetings.length} classes`
	);
	const full = $derived(store.meetings.length >= LIMITS.meetings);

	function edgeOf(meeting: Meeting): string | undefined {
		const slot = store.colors[subjectKey(meeting.code)];
		return slot === undefined ? undefined : STYLES[store.style].slots[slot]?.edge;
	}

	function fieldsOf(issue: Issue, meeting: Meeting): Field[] {
		switch (issue.kind) {
			case 'missing-code':
				return ['code'];
			case 'missing-schedule':
				return (['days', 'start', 'end'] as const)
					.filter((key) => meeting[key] === null)
					.sort((a, b) => Number(a === 'days') - Number(b === 'days'));
			case 'invalid-range':
				return ['end', 'start'];
			default:
				return ['start', 'end', 'days'];
		}
	}

	/** Doubts the student chose to go through one by one */
	let alone = $state.raw<ReadonlySet<string>>(new Set());
	const groups = $derived(groupDoubts(store.meetings, alone));
	const grouped = $derived(
		new Set(groups.flatMap(({ kind, classes }) => classes.map((m) => doubtKey(m, kind))))
	);

	/** "The end time could not be read" already says that an end time is needed */
	function saidByDoubt(issue: Issue, meeting: Meeting) {
		if (issue.kind !== 'missing-code' && issue.kind !== 'missing-schedule') return false;
		const unread = meeting.flags.filter((f) => f.kind === 'unread' && !f.confirmed);
		return fieldsOf(issue, meeting).every((field) => unread.some((f) => f.field === field));
	}

	const warnings = $derived(
		new Map(
			store.meetings.map((meeting) => [
				meeting.id,
				store.issues
					.filter((issue) => issue.ids.includes(meeting.id) && !saidByDoubt(issue, meeting))
					.flatMap((issue): Warning[] =>
						issue.kind === 'open-flag'
							? meeting.flags
									.filter((flag) => !flag.confirmed)
									.map((flag) => {
										const doubt = doubtOf(flag, meeting);
										return {
											text: doubt.text,
											fields: [flag.field],
											missing: false,
											doubt,
											asked: grouped.has(doubtKey(meeting, flag.kind))
										};
									})
							: [
									{
										text: issueText(issue, meeting.id, store.meetings),
										fields: fieldsOf(issue, meeting),
										missing: issue.kind === 'missing-code' || issue.kind === 'missing-schedule'
									}
								]
					)
			])
		)
	);

	// New overlaps and odd times are read out. Ones already there when the page opens are not.
	let announced = $state('');
	const spoken = ['clash', 'invalid-range', 'unusual-time'];
	let known: Set<string> | undefined;
	$effect(() => {
		const now = new Map(
			store.issues
				.filter((issue) => spoken.includes(issue.kind))
				.map((issue) => {
					const id = issue.ids[0]!;
					const code = store.meetings.find((m) => m.id === id)?.code || 'A class';
					const text = issueText(issue, id, store.meetings);
					return [`${issue.kind} ${issue.ids.join(' ')}`, `${code}: ${text}`];
				})
		);
		const before = known;
		known = new Set(now.keys());
		const added = [...now].filter(([key]) => before && !before.has(key));
		if (added.length) announced = added.map(([, text]) => text).join('. ');
		// Emptied once it is fixed, or the same problem coming back would not be read out again
		else if ([...(before ?? [])].some((key) => !now.has(key))) announced = '';
	});

	let deleted = $state.raw<{ id: string; text: string; after: readonly Meeting[] } | null>(null);
	let timer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => () => clearTimeout(timer));
	// Once something else changes, Undo would no longer bring back this class
	const toast = $derived(deleted && deleted.after === store.meetings ? deleted : null);

	function focusCard(id: string | undefined) {
		const summaries = list?.querySelectorAll<HTMLElement>('[data-summary]') ?? [];
		const found = [...summaries].find((el) => el.dataset.summary === id);
		(found ?? addButton)?.focus();
	}

	function add() {
		const slide = holdPlaces(list);
		const id = store.add();
		if (!id) return;
		openId = freshId = id;
		// Phones only bring up the keyboard when focus moves during the tap itself
		flushSync();
		const summaries = list?.querySelectorAll<HTMLElement>('[data-summary]') ?? [];
		const summary = [...summaries].find((el) => el.dataset.summary === id);
		summary?.parentElement?.querySelector<HTMLInputElement>('input[data-key="code"]')?.focus();
		slide();
	}

	function toggle(id: string) {
		const resize = holdHeights(list);
		openId = openId === id ? null : id;
		freshId = null;
		flushSync();
		resize();
	}

	/** A lecture and its lab ask the same thing about their code, so one answer is for both */
	function sameQuestion({ code }: Meeting): string[] {
		return store.meetings
			.filter((m) => m.code === code)
			.filter((m) => m.flags.some((flag) => flag.kind === 'suspect-code' && !flag.confirmed))
			.map((m) => m.id);
	}

	function change(id: string, update: Partial<Omit<Meeting, 'id' | 'flags'>>) {
		const meeting = store.meetings.find((m) => m.id === id);
		// A field can report late, after its class was deleted or its time was switched off
		if (!meeting) return;
		if (meeting.noSetTime && ['days', 'start', 'end'].some((key) => key in update)) return;
		const { code } = update;
		const isAnswer = meeting.flags.some(
			(flag) =>
				flag.kind === 'suspect-code' && flag.options?.some((option) => code && option.code === code)
		);
		store.update(isAnswer ? sameQuestion(meeting) : id, update);
	}

	function keep(id: string, { kind, field }: ReadFlag) {
		const meeting = store.meetings.find((m) => m.id === id);
		const ids = kind === 'suspect-code' && meeting ? sameQuestion(meeting) : [id];
		store.answerFlags(ids, kind, field);
		// The button that was pressed is gone now
		flushSync();
		focusCard(id);
	}

	function answerAll({ kind, classes }: DoubtGroup) {
		store.answerFlags(
			classes.map((m) => m.id),
			kind
		);
		flushSync();
		focusCard(classes[0]!.id);
	}

	function checkEach({ kind, classes }: DoubtGroup) {
		const resize = holdHeights(list);
		alone = new Set([...alone, ...classes.map((m) => doubtKey(m, kind))]);
		openCard(classes[0]!.id);
		resize();
	}

	function openCard(id: string) {
		openId = id;
		freshId = null;
		flushSync();
		focusCard(id);
	}

	/** Goes to what has to be fixed. Without an issue, to the first one from the top of the page. */
	function fix(issue?: Issue) {
		const first = issue ?? store.issues.find(({ blocks, ids }) => blocks && ids.length);
		const id = first?.ids[0];
		if (store.unreadCount && !issue?.ids.length) {
			goTo(list?.querySelector<HTMLElement>('#unread'));
		} else if (!issue && groups.length) {
			goTo(list?.querySelector<HTMLElement>(`#ask-${groups[0]!.id}`));
		} else if (id) {
			openCard(id);
			goTo(document.activeElement as HTMLElement);
		}
	}

	function addUnread(line: UnreadLine) {
		const slide = holdPlaces(list);
		const id = store.addUnread(line);
		if (!id) return;
		openCard(id);
		slide();
	}

	function dismiss(line: UnreadLine | null) {
		store.dismissUnread(line);
		// The button that was pressed is gone now
		flushSync();
		const next = list?.querySelector<HTMLElement>(store.unreadCount ? '#unread' : '[data-next]');
		// Only the last thing to fix leads on to confirming. Otherwise the page stays where it is.
		if (store.canConfirm) goTo(next, 'center');
		else (next ?? addButton)?.focus({ preventScroll: true });
	}

	function remove(id: string) {
		const index = store.meetings.findIndex((m) => m.id === id);
		if (index < 0) return;
		const name = store.meetings[index]!.code || 'Class';
		const slide = holdPlaces(list);
		store.remove(id);
		openId = freshId = null;
		deleted = { id, text: `${name} deleted`, after: store.meetings };
		clearTimeout(timer);
		timer = setTimeout(() => (deleted = null), 8000);
		flushSync();
		focusCard(store.meetings[index]?.id);
		slide();
	}

	function restore() {
		const slide = holdPlaces(list);
		const id = deleted?.id;
		deleted = null;
		store.undo();
		flushSync();
		focusCard(id);
		slide();
	}

	function undo() {
		const slide = holdPlaces(list);
		deleted = null;
		store.undo();
		flushSync();
		// A button that switches itself off drops the keyboard focus
		if (!store.canUndo) addButton?.focus({ preventScroll: true });
		slide();
	}

	function clear() {
		dialog?.close();
		store.clear();
		openId = freshId = null;
		deleted = null;
		flushSync();
		addButton?.focus();
	}
</script>

{#snippet addClass()}
	<button
		type="button"
		class="d-btn add"
		bind:this={addButton}
		disabled={full}
		aria-describedby={full ? 'list-full' : undefined}
		onclick={add}
	>
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
		</svg>
		Add class
	</button>
{/snippet}

<div class="editor" bind:this={list}>
	<section aria-labelledby="add">
		<StepHeading step={1} id="add" state={empty || adding ? 'current' : 'done'}>
			Add your classes
		</StepHeading>
		<div class="parts">
			<PasteBox {store} hold={() => holdPlaces(list)} bind:opened={adding} />
			{#if empty}
				<p class="or">Or type them in yourself. Each one takes a code, days and times.</p>
				<div class="actions">{@render addClass()}</div>
			{/if}
		</div>
	</section>

	<section aria-labelledby="classes">
		<StepHeading
			step={2}
			id="classes"
			state={store.confirmed ? 'done' : empty || adding ? 'later' : 'current'}
			aside={empty ? undefined : count}
			bind:el={checkHeading}
		>
			Check your classes
		</StepHeading>
		<div class="parts">
			<SharedSchedule
				{store}
				onshow={() => !inApp && checkHeading?.scrollIntoView()}
				ondone={() => checkHeading?.focus({ preventScroll: true })}
				hold={() => holdPlaces(list)}
			/>
			<UnreadLines {store} {full} onadd={addUnread} ondismiss={dismiss} />
			<Doubts {groups} onyes={answerAll} oneach={checkEach} />

			{#if empty}
				<p class="or">They will show here, so you can fix anything that is wrong.</p>
			{:else}
				<ul class="classes">
					{#each store.meetings as meeting (meeting.id)}
						<li>
							<ClassCard
								{meeting}
								edge={edgeOf(meeting)}
								warnings={warnings.get(meeting.id) ?? []}
								open={openId === meeting.id}
								fresh={freshId === meeting.id}
								ontoggle={() => toggle(meeting.id)}
								ondelete={() => remove(meeting.id)}
								onchange={(update) => change(meeting.id, update)}
								onkeep={(flag) => keep(meeting.id, flag)}
							/>
						</li>
					{/each}
				</ul>
			{/if}

			{#if !empty || store.canUndo}
				<div class="actions">
					{#if !empty}{@render addClass()}{/if}
					<button type="button" class="d-btn" disabled={!store.canUndo} onclick={undo}>
						<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
							<path
								d="M6 3 3 6l3 3M3 6h6.5a3.5 3.5 0 0 1 0 7H7"
								fill="none"
								stroke="currentColor"
								stroke-width="1.75"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
						Undo
					</button>
					{#if !empty}
						<button type="button" class="d-btn d-btn-ghost" onclick={() => dialog?.showModal()}>
							Delete all classes
						</button>
					{/if}
				</div>
			{/if}

			{#if full}
				<p class="note" id="list-full">The list is full at {LIMITS.meetings} classes.</p>
			{/if}

			<p class="note" role="status">
				{#if !store.savedOnDevice}
					<span class="unsaved">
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
						This browser is not keeping your schedule. It will be gone when you close the page.
					</span>
				{:else if !empty}
					Saved on this device
				{/if}
			</p>

			{#if !empty}<ConfirmStep {store} primary={!adding} onfix={fix} {onnext} />{/if}
		</div>
	</section>

	<p class="sr-only" role="status">{announced}</p>

	<div class="toast-area" role="status">
		{#if toast}
			<div class="toast">
				<span>{toast.text}</span>
				<button type="button" onclick={restore}>Undo</button>
			</div>
		{/if}
	</div>

	<dialog bind:this={dialog} aria-labelledby="clear-title" aria-describedby="clear-text">
		<h3 id="clear-title">Delete all classes?</h3>
		<p id="clear-text">You can still undo this until you close the page.</p>
		<form method="dialog">
			<button class="d-btn">Keep them</button>
			<button type="button" class="d-btn danger" onclick={clear}>Delete all</button>
		</form>
	</dialog>
</div>

<style>
	.editor {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 56px;
		min-width: 0;
	}

	section {
		min-width: 0;
	}

	.parts {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 16px;
	}

	ul {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
		/* Cards keep their height while the list itself is shrinking */
		align-content: start;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.or {
		color: var(--text-muted);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
	}

	/* A full row on a phone, so the main action is easy to hit */
	.add {
		flex: 1 0 100%;
		scroll-margin-block: 5.625rem;
	}

	@media (min-width: 480px) {
		.add {
			flex: 0 0 auto;
			margin-right: auto;
		}
	}

	.note {
		color: var(--text-muted);
		font-size: var(--text-small);
	}

	.note:empty {
		margin-top: -16px;
	}

	.unsaved {
		display: flex;
		gap: 8px;
		color: var(--warning-text);
	}

	.unsaved svg {
		flex: none;
		margin-top: 2px;
	}

	.toast-area {
		position: fixed;
		inset: auto 16px calc(16px + env(safe-area-inset-bottom)) 16px;
		z-index: 20;
		display: flex;
		justify-content: center;
		pointer-events: none;
	}

	.toast {
		display: flex;
		align-items: center;
		gap: 16px;
		max-width: 100%;
		min-height: 52px;
		padding: 4px 4px 4px 20px;
		border-radius: 999px;
		background: var(--text);
		color: var(--bg);
		overflow-wrap: anywhere;
		pointer-events: auto;
		animation: rise 200ms ease-out;
	}

	.toast button {
		flex: none;
		min-width: 64px;
		min-height: 44px;
		border: 0;
		border-radius: 999px;
		background: none;
		color: inherit;
		font-weight: 700;
		cursor: pointer;
	}

	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}

	dialog {
		width: min(22.5rem, calc(100% - 32px));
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

	@media (prefers-reduced-motion: reduce) {
		.toast {
			animation: none;
		}
	}
</style>
