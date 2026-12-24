<script lang="ts">
	import { site } from '#lib/site.ts';
	import ThemeToggle from './ThemeToggle.svelte';
</script>

<header>
	<div class="bar">
		<a href="/">{site.name}</a>
		<ThemeToggle />
	</div>
</header>

<style>
	header {
		position: sticky;
		top: 0;
		z-index: 10;
		border-bottom: 1px solid var(--line);
		background: var(--bg-glass);
		-webkit-backdrop-filter: blur(20px) saturate(180%);
		backdrop-filter: blur(20px) saturate(180%);
		/* ThemeToggle fits itself to this width */
		container-type: inline-size;
	}

	@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
		header {
			-webkit-backdrop-filter: none;
			backdrop-filter: none;
			background: var(--bg);
		}
	}

	/* With very large text the bar can take two rows, too much to keep on screen */
	@media (max-width: 15em) {
		header {
			position: static;
		}
	}

	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 4px 8px;
		min-height: 60px;
		padding: 4px 16px;
	}

	a {
		display: inline-flex;
		align-items: center;
		min-height: var(--size-button);
		border-radius: 4px;
		color: var(--text);
		font-size: var(--text-title-small);
		font-weight: 600;
		letter-spacing: -0.02em;
		line-height: 1.2;
		text-decoration: none;
	}

	/* Full-width bar: name at the left edge, theme control at the right edge */
	@media (min-width: 640px) {
		.bar {
			min-height: 76px;
			padding-inline: 36px;
		}
	}
</style>
