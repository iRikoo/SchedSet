<script lang="ts">
	import { site } from '#lib/site.ts';

	const year = new Date().getFullYear();
</script>

<footer>
	<p>© {year} {site.author}</p>
	<a href={site.directKit}>More tools on DirectKit</a>
	<a href={site.github} target="_blank" rel="noopener noreferrer">
		GitHub<span class="sr-only">, opens in a new tab</span>
	</a>
</footer>

<style>
	footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 0 20px;
		width: 100%;
		max-width: calc(var(--content-width) + 2 * var(--gutter));
		margin-inline: auto;
		padding: 24px var(--gutter);
		color: var(--text-muted);
		font-size: var(--text-small);
	}

	a {
		position: relative;
		display: inline-flex;
		align-items: center;
		min-height: var(--size-button);
		border-radius: 4px;
		color: inherit;
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	a:hover {
		color: var(--text);
	}
</style>
