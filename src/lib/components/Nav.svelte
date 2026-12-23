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
	}

	.bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 60px;
		padding-inline: 16px;
	}

	a {
		border-radius: 4px;
		color: var(--text);
		font-size: 1.1875rem;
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

		a {
			font-size: 1.375rem;
		}
	}
</style>
