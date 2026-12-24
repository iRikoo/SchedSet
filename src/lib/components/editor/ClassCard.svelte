<script lang="ts" module>
	import type { Doubt } from './doubt-text.ts';

	export interface Warning {
		text: string;
		/** The fields it is about */
		fields: Field[];
		/** Something not filled in yet, which a new class shows as a hint instead */
		missing: boolean;
		/** Set when this is a question from reading, with buttons to answer it */
		doubt?: Doubt;
		/** The same question is asked above the list, for several classes at once */
		asked?: boolean;
	}
</script>

<script lang="ts">
	import { formatRange, formatSpan, formatTime } from '#lib/schedule/format.ts';
	import { LIMITS } from '#lib/schedule/schema.ts';
	import type { Field, Meeting, ReadFlag } from '#lib/schedule/types.ts';
	import { isPaste, pasteIsCut } from '../paste.ts';
	import DayPicker from './DayPicker.svelte';
	import { stillNeeds } from './issue-text.ts';
	import { press } from './press.svelte.ts';
	import TimeField from './TimeField.svelte';

	interface Props {
		meeting: Meeting;
		/** The color of its blocks in the picture, once it has a code */
		edge?: string;
		warnings: Warning[];
		open: boolean;
		/** Just added and still open */
		fresh: boolean;
		ontoggle: () => void;
		ondelete: () => void;
		onchange: (change: Partial<Omit<Meeting, 'id' | 'flags'>>) => void;
		/** The doubt was looked at, and the value is right */
		onkeep: (flag: ReadFlag) => void;
	}
	let { meeting, edge, warnings, open, fresh, ontoggle, ondelete, onchange, onkeep }: Props =
		$props();
	const uid = $props.id();

	let card: HTMLElement | undefined = $state();

	let shown = $state.raw<Warning[]>([]);
	let hint = $state('');
	$effect.pre(() => {
		if (press.down) return;
		shown = open && fresh ? warnings.filter((w) => !w.missing) : warnings;
		hint = open && fresh ? stillNeeds(meeting) : '';
	});

	const when = $derived.by(() => {
		const { days, start, end, room, noSetTime } = meeting;
		let time = '';
		if (start !== null && end !== null) time = formatRange(start, end);
		else if (start !== null) time = `Starts ${formatTime(start)}`;
		else if (end !== null) time = `Ends ${formatTime(end)}`;
		return [noSetTime ? 'No set time' : days && formatSpan(days), time, room].filter(Boolean);
	});

	const PLACES = { code: 'code', type: 'type', days: 'days', time: 'time', room: 'room' } as const;
	/** What the questions above the list ask about this class. Said in a few words, not once more. */
	const above = $derived.by(() => {
		const fields = shown.filter((w) => w.asked).flatMap((w) => w.fields.map(area));
		return [...new Set(fields)].map((name) => PLACES[name as keyof typeof PLACES]).join(' and ');
	});
	const own = $derived(shown.flatMap((item, i) => (item.asked ? [] : [{ item, i }])));
	const backwards = $derived(
		meeting.start !== null && meeting.end !== null && meeting.end <= meeting.start
	);
	const types = [
		['', 'Not set'],
		['lec', 'Lecture'],
		['lab', 'Lab']
	] as const;
	const typeName = $derived(meeting.type && { lec: 'Lecture', lab: 'Lab' }[meeting.type]);

	/** Another reading was picked, so the button that was pressed is about to go */
	function pick(change: Doubt['options'][number]['change']) {
		card?.querySelector<HTMLElement>('[data-summary]')?.focus({ preventScroll: true });
		onchange(change as Partial<Omit<Meeting, 'id' | 'flags'>>);
	}

	/** Where a warning is printed: under the first field it is about */
	function area(field: Field) {
		return field === 'start' || field === 'end' ? 'time' : field;
	}

	function describedby(field: Field): string | undefined {
		const ids = shown.flatMap((w, i) => (w.fields.includes(field) ? [`${uid}-w${i}`] : []));
		const empty = field === 'code' ? !meeting.code : meeting[field] === null;
		if (hint && empty && field !== 'room' && field !== 'type') ids.push(`${uid}-hint`);
		return ids.join(' ') || undefined;
	}

	type TextKey = 'code' | 'name' | 'room';

	// The input's defaultValue holds what was last saved, to tell whether it has unsaved text
	function save(input: HTMLInputElement, key: TextKey, send = onchange) {
		if (input.value === input.defaultValue) return;
		input.defaultValue = input.value;
		send({ [key]: input.value });
	}

	function text(key: TextKey) {
		return (input: HTMLInputElement) => {
			let known: string | undefined;
			// Only a change in the store writes to the input, or typing would be undone
			$effect(() => {
				const next = meeting[key] ?? '';
				if (next === known) return;
				known = next;
				input.defaultValue = next;
				input.value = next;
			});
			return () => {
				const send = onchange;
				const value = input.value;
				if (value === input.defaultValue) return;
				input.defaultValue = value;
				// Saved after the screen has finished changing
				queueMicrotask(() => send({ [key]: value }));
			};
		};
	}

	/** The field whose last paste was too long */
	let cutKey = $state<TextKey | null>(null);

	function saveAll() {
		for (const input of card?.querySelectorAll<HTMLInputElement>('input[data-key]') ?? []) {
			save(input, input.dataset.key as TextKey);
		}
	}
</script>

<svelte:window onpagehide={saveAll} />
<!-- Phones may close a page in the background without another word -->
<svelte:document onvisibilitychange={() => document.hidden && saveAll()} />

{#snippet warning(text: string, id: string)}
	<p class="warning" {id}>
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
		<span>{text}</span>
	</p>
{/snippet}

{#snippet asked(item: Warning, id: string)}
	<div>
		{@render warning(item.text, id)}
		{#if item.doubt && (open || !item.asked) && (item.doubt.keep || item.doubt.options.length)}
			{const { flag, keep, options } = $derived(item.doubt)}
			<div class="answers">
				{#if keep}
					<button type="button" class="d-btn" aria-describedby={id} onclick={() => onkeep(flag)}>
						{keep}
					</button>
				{/if}
				{#each options as option (option.label)}
					<button
						type="button"
						class="d-btn"
						aria-describedby={id}
						onclick={() => pick(option.change)}
					>
						{option.label}
					</button>
				{/each}
			</div>
		{/if}
	</div>
{/snippet}

{#snippet under(name: string)}
	{#each shown as item, i (i)}
		{#if area(item.fields[0] ?? 'code') === name}
			{@render asked(item, `${uid}-w${i}`)}
		{/if}
	{/each}
{/snippet}

{#snippet field(key: TextKey, label: string, capitals: 'characters' | 'words')}
	<div class="field">
		<label for="{uid}-{key}">{label}</label>
		<input
			id="{uid}-{key}"
			class="d-input"
			data-key={key}
			type="text"
			maxlength={LIMITS[key]}
			autocomplete="off"
			autocapitalize={capitals}
			spellcheck="false"
			enterkeyhint="done"
			aria-describedby={[key !== 'name' && describedby(key), cutKey === key && `${uid}-cut`]
				.filter(Boolean)
				.join(' ') || undefined}
			onpaste={(event) => (cutKey = pasteIsCut(event) ? key : null)}
			oninput={(event) => !isPaste(event) && (cutKey = null)}
			onblur={(event) => save(event.currentTarget, key)}
			onkeydown={(event) => event.key === 'Enter' && save(event.currentTarget, key)}
			{@attach text(key)}
		/>
		{#if cutKey === key}
			{@render warning(`Cut to ${LIMITS[key]} characters. Check it.`, `${uid}-cut`)}
		{/if}
	</div>
{/snippet}

<article class={{ open }} style:--edge={edge} bind:this={card}>
	<button
		type="button"
		class="summary"
		data-summary={meeting.id}
		aria-expanded={open}
		aria-describedby={!open && shown.length
			? [...own.map(({ i }) => `${uid}-w${i}`), above && `${uid}-above`].filter(Boolean).join(' ')
			: undefined}
		onclick={ontoggle}
	>
		<span class="lines">
			<span class="title">
				<strong class={{ none: !meeting.code }}>{meeting.code || 'No code'}</strong>
				{#if typeName}<span class="type">{typeName}</span>{/if}
			</span>
			{#if !open}
				{#if meeting.name}<span class="name">{meeting.name}</span>{/if}
				{#if when.length}
					<span class="when">
						{#each when as part, i (i)}{#if i}{' · '}{/if}<span>{part}</span>{/each}
					</span>
				{/if}
			{/if}
		</span>
		{#if open}
			<span class="done">Done</span>
		{:else}
			<svg class="chevron" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				<path
					d="m4 6 4 4 4-4"
					fill="none"
					stroke="currentColor"
					stroke-width="1.75"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
		{/if}
	</button>

	{#if !open && shown.length}
		<div class="closed-warnings">
			{#each own as { item, i } (i)}
				{@render asked(item, `${uid}-w${i}`)}
			{/each}
			{#if above}{@render warning(`Asked above: ${above}`, `${uid}-above`)}{/if}
		</div>
	{/if}

	{#if open}
		<div class="body">
			{@render field('code', 'Subject code', 'characters')}
			{@render under('code')}
			{@render field('name', 'Subject name', 'words')}

			<fieldset aria-describedby={describedby('type')}>
				<legend>Type</legend>
				<div
					class="slide-track"
					style:--n={types.length}
					style:--i={types.findIndex(([value]) => value === (meeting.type ?? ''))}
				>
					<div class="slide-thumb" aria-hidden="true"></div>
					{#each types as [value, label] (value)}
						<label>
							<input
								type="radio"
								name="{uid}-type"
								{value}
								checked={(meeting.type ?? '') === value}
								onchange={() => onchange({ type: (value || undefined) as Meeting['type'] })}
							/>
							<span>{label}</span>
						</label>
					{/each}
				</div>
			</fieldset>
			{@render under('type')}

			{#if !meeting.noSetTime}
				<DayPicker
					days={meeting.days}
					describedby={describedby('days')}
					onchange={(days) => onchange({ days })}
				/>
				{@render under('days')}
				<div class="times">
					<TimeField
						label="Starts"
						field="start"
						value={meeting.start}
						describedby={describedby('start')}
						invalid={backwards}
						oncommit={(start) => onchange({ start })}
					/>
					<TimeField
						label="Ends"
						field="end"
						value={meeting.end}
						describedby={describedby('end')}
						invalid={backwards}
						oncommit={(end) => onchange({ end })}
					/>
				</div>
				{@render under('time')}
			{/if}

			<label class="check">
				<input
					type="checkbox"
					class="d-checkbox"
					checked={meeting.noSetTime === true}
					onchange={(event) => onchange({ noSetTime: event.currentTarget.checked || undefined })}
				/>
				<span>No set time</span>
			</label>

			{@render field('room', 'Room', 'characters')}
			{@render under('room')}

			{#if hint}<p class="hint" id="{uid}-hint">{hint}</p>{/if}

			<button type="button" class="d-btn d-btn-ghost delete danger" onclick={ondelete}>
				Delete class
			</button>
		</div>
	{/if}
</article>

<style>
	article {
		min-width: 0;
		border: 1px solid var(--card-border);
		border-radius: var(--radius-box);
		background: var(--card-bg);
		box-shadow: var(--shadow-card);
	}

	.summary {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		min-height: 60px;
		padding: 14px 16px 14px 28px;
		border: 0;
		border-radius: var(--radius-box);
		background: none;
		color: var(--text);
		text-align: left;
		cursor: pointer;
		/* Keeps a focused card clear of the sticky top bar */
		scroll-margin-top: 5.625rem;
	}

	/* Ties the card to its blocks in the picture */
	.summary::before {
		position: absolute;
		inset: 14px auto 14px 12px;
		width: 4px;
		border-radius: 2px;
		background: var(--edge, var(--line));
		content: '';
		transition: background-color 250ms ease-out;
	}

	.summary:hover .chevron,
	.summary:hover .done {
		color: var(--text);
	}

	.lines {
		display: grid;
		gap: 2px;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.title {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: 8px;
	}

	strong {
		font-weight: 600;
	}

	strong.none,
	.type,
	.name {
		color: var(--text-muted);
	}

	.type,
	.name {
		font-size: var(--text-small);
	}

	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.when {
		font-size: var(--text-control);
		font-variant-numeric: tabular-nums;
	}

	/* A line may end between two parts, but not in the middle of a time */
	.when span {
		display: inline-block;
	}

	.chevron {
		flex: none;
		color: var(--text-muted);
		transition: color 150ms ease-out;
	}

	.done {
		flex: none;
		color: var(--text-muted);
		font-size: var(--text-small);
		font-weight: 500;
	}

	.closed-warnings {
		display: grid;
		gap: 4px;
		padding: 0 16px 14px 28px;
	}

	.warning {
		display: flex;
		gap: 8px;
		color: var(--warning-text);
		font-size: var(--text-small);
		line-height: 1.4;
		overflow-wrap: anywhere;
	}

	.warning svg {
		flex: none;
		margin-top: 2px;
	}

	.answers {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin-block: 8px 4px;
		padding-left: 24px;
	}

	.answers :global(.d-btn) {
		--d-btn-color: var(--btn-on-card);
	}

	.body {
		/* The Type options stack when there is no room for them side by side */
		container-type: inline-size;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 16px;
		padding: 0 16px 16px;
		animation: appear 180ms ease-out;
	}

	@keyframes appear {
		from {
			opacity: 0;
			transform: translateY(-4px);
		}
	}

	.field {
		display: grid;
		gap: 6px;
	}

	.field label,
	legend {
		color: var(--text-muted);
		font-size: var(--text-small);
		font-weight: 500;
	}

	.field input {
		width: 100%;
		font-size: var(--font-size-min);
		scroll-margin-top: 6.875rem;
	}

	fieldset {
		min-width: 0;
	}

	legend {
		margin-bottom: 6px;
	}

	:global([data-theme='dark']) .slide-track {
		background: var(--bg);
	}

	.slide-track label {
		position: relative;
		display: grid;
		cursor: pointer;
	}

	/* Still there for the keyboard and screen readers, and as big as the segment */
	.slide-track input {
		position: absolute;
		inset: 0;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}

	.slide-track span {
		display: grid;
		place-items: center;
		min-height: 44px;
		border-radius: 999px;
		color: var(--text-muted);
		font-size: var(--text-small);
		font-weight: 500;
		pointer-events: none;
		transition: color 200ms ease-out;
	}

	.slide-track input:checked + span {
		color: var(--text);
		font-weight: 600;
	}

	.slide-track input:focus-visible + span {
		outline: 2px solid var(--color-primary);
		outline-offset: 1px;
	}

	.times {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.75rem), 1fr));
		gap: 12px;
	}

	.check {
		display: flex;
		align-items: center;
		gap: 10px;
		justify-self: start;
		min-height: 44px;
		cursor: pointer;
	}

	/* The theme's round corners would make it look like a radio button */
	.check input {
		border-radius: 6px;
	}

	.hint {
		color: var(--text-muted);
		font-size: var(--text-small);
	}

	.delete {
		justify-self: start;
		margin-left: -12px;
		padding-inline: 12px;
	}

	@media (prefers-reduced-motion: reduce) {
		.body {
			animation: none;
		}

		.summary::before,
		.chevron,
		.slide-track span {
			transition: none;
		}
	}

	@media (forced-colors: active) {
		.slide-track input:checked + span {
			border: 2px solid Highlight;
		}
	}
</style>
