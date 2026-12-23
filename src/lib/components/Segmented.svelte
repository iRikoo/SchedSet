<script lang="ts" generics="T extends string">
	interface Props {
		legend: string;
		name: string;
		options: readonly { value: T; label: string }[];
		value: T;
		onpick: (value: T) => void;
	}
	let { legend, name, options, value, onpick }: Props = $props();

	const picked = $derived(options.findIndex((option) => option.value === value));
</script>

<fieldset style:--n={options.length} style:--i={picked}>
	<legend>{legend}</legend>
	<div class="track">
		{#if picked >= 0}<div class="slide-thumb" aria-hidden="true"></div>{/if}
		{#each options as option (option.value)}
			<label>
				<input
					type="radio"
					{name}
					value={option.value}
					checked={option.value === value}
					onchange={() => onpick(option.value)}
				/>
				<span>{option.label}</span>
			</label>
		{/each}
	</div>
</fieldset>

<style>
	/* As wide as its longest label needs, so two share a row only where no label gets cramped */
	fieldset {
		flex: var(--n) 1 max-content;
		min-width: 0;
	}

	legend {
		margin-bottom: 6px;
		color: var(--text-muted);
		font-size: 0.875rem;
	}

	.track {
		position: relative;
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
		padding: 2px;
		border-radius: 999px;
		background: var(--bg-elevated);
	}

	label {
		position: relative;
		cursor: pointer;
	}

	/* Covers the label, so it is still there for screen readers and the keyboard */
	input {
		position: absolute;
		inset: 0;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}

	span {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		padding-inline: 4px;
		border-radius: 999px;
		color: var(--text-muted);
		font-size: 0.9375rem;
		font-weight: 500;
		text-align: center;
		transition: color 200ms ease-out;
	}

	/* More room at the sides, given up on the narrowest phones before a label breaks in two */
	span::before,
	span::after {
		flex-shrink: 1000000;
		width: 10px;
		content: '';
	}

	input:hover + span {
		color: var(--text);
	}

	input:checked + span {
		color: var(--text);
	}

	input:focus-visible + span {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	@media (prefers-reduced-motion: reduce) {
		span {
			transition: none;
		}
	}

	/* Windows high contrast removes backgrounds, so outline the selection instead. */
	@media (forced-colors: active) {
		input:checked + span {
			border: 2px solid Highlight;
		}
	}
</style>
