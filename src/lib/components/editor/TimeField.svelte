<script lang="ts">
	import { untrack } from 'svelte';
	import { press } from './press.svelte.ts';
	import { fromInputValue, toInputValue } from './time-value.ts';

	interface Props {
		label: string;
		field: 'start' | 'end';
		value: number | null;
		describedby?: string;
		invalid?: boolean;
		oncommit: (minutes: number | null) => void;
	}
	let { label, field, value, describedby, invalid, oncommit }: Props = $props();
	const id = $props.id();

	let input: HTMLInputElement | undefined;
	// What the store held, and what the input showed, the last time the two agreed
	let known: number | null | undefined;
	let shown = '';
	let timer: ReturnType<typeof setTimeout> | undefined;
	let partial = $state(false);
	let unfinished = $state(false);
	$effect.pre(() => {
		if (!press.down) unfinished = partial;
	});

	// Only a change in the store writes to the input, or half-typed text would be wiped
	$effect(() => {
		if (value === known || !input) return;
		known = value;
		input.value = shown = toInputValue(value);
		partial = false;
	});

	function commit() {
		clearTimeout(timer);
		if (!input || input.value === shown) return;
		shown = input.value;
		known = fromInputValue(shown, field);
		oncommit(known);
	}

	function leave() {
		commit();
		partial = input?.validity.badInput ?? false;
	}

	// Phone pickers keep the focus, so waiting for the field to be left is not enough
	function later() {
		partial = false;
		clearTimeout(timer);
		timer = setTimeout(commit, 800);
	}

	function attach(element: HTMLInputElement) {
		input = element;
		const save = untrack(() => oncommit);
		return () => {
			clearTimeout(timer);
			if (element.value === shown) return;
			const minutes = fromInputValue(
				element.value,
				untrack(() => field)
			);
			shown = element.value;
			// Saved after the screen has finished changing
			queueMicrotask(() => save(minutes));
		};
	}
</script>

<svelte:window onpagehide={commit} />
<svelte:document onvisibilitychange={() => document.hidden && commit()} />

<div class="field">
	<label for={id}>{label}</label>
	<input
		{id}
		type="time"
		class="d-input"
		aria-describedby={[describedby, unfinished && `${id}-unfinished`].filter(Boolean).join(' ') ||
			undefined}
		aria-invalid={invalid || unfinished || undefined}
		oninput={later}
		onchange={later}
		onblur={leave}
		onkeydown={(event) => event.key === 'Enter' && leave()}
		{@attach attach}
	/>
	<div class="message" role="status">
		{#if unfinished}
			<p id="{id}-unfinished">Finish the time, with AM or PM.</p>
		{/if}
	</div>
</div>

<style>
	.field {
		display: grid;
		align-content: start;
		gap: 6px;
		min-width: 0;
	}

	label {
		color: var(--text-muted);
		font-size: var(--text-small);
		font-weight: 500;
	}

	input {
		width: 100%;
		min-width: 0;
		font-size: var(--font-size-min);
	}

	/* Always there, so screen readers notice when it fills. Takes no space until then. */
	.message:not(:has(p)) {
		margin-top: -6px;
	}

	p {
		color: var(--warning-text);
		font-size: var(--text-small);
	}
</style>
