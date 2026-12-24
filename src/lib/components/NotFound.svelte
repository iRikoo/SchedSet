<script lang="ts">
	import { site } from '#lib/site.ts';
</script>

<svelte:head>
	<title>Page not found | {site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main>
	<h1>Page not found</h1>
	<p>There is nothing at this address. If a classmate sent you the link, ask for it again.</p>
	<a class="d-btn d-btn-primary" href="/">Go to the schedule page</a>
</main>

<style>
	main {
		flex: 1;
		display: grid;
		place-content: center;
		justify-items: center;
		padding: 64px 20px;
		text-align: center;
	}

	h1 {
		font-size: clamp(2.25rem, 6vw, 3.5rem);
		font-weight: 700;
	}

	p {
		margin-block: 16px 28px;
		color: var(--text-muted);
		font-size: var(--text-body);
		text-wrap: balance;
	}
</style>
