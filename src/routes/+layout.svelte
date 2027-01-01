<script lang="ts">
	import '@hackclub/theme/css';
	import '@hackclub/theme/components/button';
	import '@hackclub/theme/components/layout';
	import '@hackclub/theme/components/typography';
	import '@hackclub/theme/components/theme-toggle';
	import '../app.css';
	import { app, nav, footer } from '$lib/strings';
	import { page } from '$app/state';
	import type { LayoutData } from './$types';
	import type { Snippet } from 'svelte';
	import { dev } from '$app/environment';
	import { injectAnalytics } from '@vercel/analytics/sveltekit';

	injectAnalytics({ mode: dev ? 'development' : 'production' });

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	// the home page renders its own full-height split layout (no shared
	// header/footer — its footer lives inside the wash panel), so it skips
	// the width-constraining .container wrapper that other pages use
	const fullBleed = $derived(page.url.pathname === '/');
	// /embed renders inside other sites' iframes — no nav, no footer, no container
	const bare = $derived(page.url.pathname === '/embed');
	// /integrate builds its sections from <hc-section> (they need full width for
	// the wash tone) — keep the shared nav + footer but skip the container
	const wide = $derived(page.url.pathname === '/integrate');
</script>

{#snippet topnav()}
	<header class="topnav">
		<a class="brand" href="/">{app.name}</a>
		<nav>
			<a href="/">{nav.newCheck}</a>
			<a href="/integrate">{nav.integrate}</a>
			<hc-theme-toggle variant="icon"></hc-theme-toggle>
		</nav>
	</header>
{/snippet}

{#snippet pagefooter()}
	<footer class="footer">
		<p class="footer-tagline">{footer.tagline}</p>
		<p class="footer-credit">
			{footer.madeWith}
			<a href={footer.authorUrl} target="_blank" rel="noopener noreferrer"
				><strong>{footer.author}</strong></a
			>
			<span class="footer-dot">·</span>
			{footer.buildLabel}
			<a href={data.build.url} target="_blank" rel="noopener noreferrer"
				><span class="footer-build">{data.build.id}</span></a
			>
		</p>
	</footer>
{/snippet}

{#if fullBleed || bare}
	{@render children()}
{:else if wide}
	<div class="container" style="padding-bottom:0">
		{@render topnav()}
	</div>
	{@render children()}
	<div class="container" style="padding-bottom:24px">
		{@render pagefooter()}
	</div>
{:else}
	<div class="container">
		{@render topnav()}
		{@render children()}
		{@render pagefooter()}
	</div>
{/if}