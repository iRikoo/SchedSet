<script lang="ts" generics="T extends string">
	interface Props {
		legend: string;
		name: string;
		options: readonly { value: T; label: string }[];
		value: T;
		onpick: (value: T) => void;
	}
	let { legend, name, options, value, onpick }: Props = $props();
</script>

<fieldset>
	<legend>{legend}</legend>
	<div class="track">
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
	fieldset {
		min-width: 0;
	}

	legend {
		margin-bottom: 6px;
		color: var(--text-muted);
		font-size: 0.875rem;
	}

	.track {
		display: flex;
		padding: 2px;
		border-radius: 999px;
		background: var(--bg-elevated);
	}

	label {
		position: relative;
		flex: 1;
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
		display: grid;
		place-items: center;
		min-height: 44px;
		padding-inline: 12px;
		border-radius: 999px;
		color: var(--text-muted);
		font-size: 0.9375rem;
		font-weight: 500;
	}

	input:hover + span {
		color: var(--text);
	}

	input:checked + span {
		background: var(--bg-raised);
		box-shadow: var(--shadow-raised);
		color: var(--text);
	}

	input:focus-visible + span {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	/* Windows high contrast removes backgrounds, so outline the selection instead. */
	@media (forced-colors: active) {
		input:checked + span {
			border: 2px solid Highlight;
		}
	}
</style>
