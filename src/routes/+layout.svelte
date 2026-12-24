<script lang="ts">
	import '../app.css';
	import { app, nav } from '$lib/strings';

	let { children } = $props();
</script>

<div class="container">
	<header class="topnav">
		<a class="brand" href="/">{app.name}</a>
		<nav>
			<a href="/">{nav.newCheck}</a>
		</nav>
	</header>
	{@render children()}
	<footer class="footer">preview — pre-review for hack club shippers</footer>
</div>
