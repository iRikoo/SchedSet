<script lang="ts">
	import { site } from '#lib/site.ts';
</script>

<svelte:head>
	<title>{site.title}</title>
	<meta name="description" content={site.description} />
</svelte:head>

<main>
	<section class="hero">
		<h1><span>Messy schedule in.</span> <span>Clean one out.</span></h1>
		<p>Free, no sign-up. Your schedule stays in your browser.</p>
	</section>
</main>

<style>
	main {
		flex: 1;
		width: 100%;
		max-width: calc(var(--content-width) + 2 * var(--gutter));
		margin-inline: auto;
		padding: 0 var(--gutter) 96px;
	}

	.hero {
		padding-block: clamp(48px, 9vw, 96px) clamp(32px, 5vw, 56px);
		text-align: center;
	}

	h1 {
		font-size: clamp(2.25rem, 6vw, 3.75rem);
		font-weight: 700;
		line-height: 1.05;
	}

	/* Break between the two sentences, not inside one */
	h1 span {
		display: inline-block;
	}

	.hero p {
		margin-top: 20px;
		color: var(--text-muted);
		font-size: clamp(1.0625rem, 2.2vw, 1.25rem);
		text-wrap: balance;
	}
</style>
