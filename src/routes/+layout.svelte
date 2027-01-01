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
</script>

{#if fullBleed || bare}
	{@render children()}
{:else}
	<div class="container">
		<header class="topnav">
			<a class="brand" href="/">{app.name}</a>
			<nav>
				<a href="/">{nav.newCheck}</a>
				<a href="/integrate">{nav.integrate}</a>
				<hc-theme-toggle variant="icon"></hc-theme-toggle>
			</nav>
		</header>
		{@render children()}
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
	</div>
{/if}