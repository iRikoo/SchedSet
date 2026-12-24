<script lang="ts">
	import { theme, themeChoices } from '#lib/theme.ts';

	const labels = { light: 'Light', dark: 'Dark', system: 'System' };
</script>

<div class="toggle" role="group" aria-label="Color theme">
	<span class="thumb" aria-hidden="true"></span>
	{#each themeChoices as choice (choice)}
		<!-- Clicks are handled by static/theme.js, through data-choice -->
		<button type="button" data-choice={choice} aria-pressed={$theme === choice}>
			{labels[choice]}
		</button>
	{/each}
</div>

<style>
	.toggle {
		position: relative;
		display: inline-grid;
		/* Never squeezed, so the three parts stay equal and the thumb lines up */
		flex: none;
		grid-template-columns: repeat(3, 1fr);
		padding: 2px;
		border-radius: 999px;
		background: var(--bg-elevated);
	}

	/* The selected look follows the attribute set in static/theme.js, not the store,
	   so the right segment is highlighted from the very first paint. */
	.thumb {
		position: absolute;
		inset: 2px auto 2px 2px;
		width: calc((100% - 4px) / 3);
		border-radius: 999px;
		background: var(--bg-raised);
		box-shadow: var(--shadow-raised);
		transform: translateX(200%);
		transition: transform 220ms ease-out;
	}

	:global([data-theme-choice='light']) .thumb {
		transform: translateX(0);
	}

	:global([data-theme-choice='dark']) .thumb {
		transform: translateX(100%);
	}

	button {
		position: relative;
		min-height: 32px;
		padding: 0 8px;
		border: 0;
		border-radius: 999px;
		background: none;
		color: var(--text-muted);
		font-size: var(--text-caption);
		font-weight: 500;
		cursor: pointer;
		transition: color 200ms ease-out;
	}

	/* Taller tap area than the visible button */
	button::after {
		position: absolute;
		inset: -6px 0;
		content: '';
	}

	@media (min-width: 400px) {
		button {
			padding: 0 12px;
		}
	}

	/* Large text on a narrow phone. The container is the top bar. */
	@container (max-width: 12rem) {
		button {
			padding: 0 2px;
		}
	}

	button:hover,
	:global([data-theme-choice='light']) button[data-choice='light'],
	:global([data-theme-choice='dark']) button[data-choice='dark'],
	:global([data-theme-choice='system']) button[data-choice='system'] {
		color: var(--text);
	}

	@media (prefers-reduced-motion: reduce) {
		.thumb,
		button {
			transition: none;
		}
	}

	@media (prefers-contrast: more) {
		.thumb {
			border: 1px solid var(--line);
		}
	}

	/* Windows high contrast removes backgrounds, so outline the selection instead. */
	@media (forced-colors: active) {
		.thumb {
			border: 2px solid Highlight;
		}
	}
</style>
