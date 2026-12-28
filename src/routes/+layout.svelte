<script lang="ts">
	import '@hackclub/theme/css';
	import '@hackclub/theme/components/button';
	import '@hackclub/theme/components/theme-toggle';
	import '../app.css';
	import { app, nav } from '$lib/strings';
	import { dev } from '$app/environment';
	import { injectAnalytics } from '@vercel/analytics/sveltekit';

	injectAnalytics({ mode: dev ? 'development' : 'production' });

	let { children } = $props();
</script>

<div class="container">
	<header class="topnav">
		<a class="brand" href="/">{app.name}</a>
		<nav>
			<a href="/">{nav.newCheck}</a>
			<hc-theme-toggle variant="icon"></hc-theme-toggle>
		</nav>
	</header>
	{@render children()}
	<footer class="footer">preview — pre-review for hack club shippers</footer>
</div>