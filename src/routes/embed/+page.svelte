<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { report as R, embed as E } from '$lib/strings';
	import ReportView from '$lib/components/ReportView.svelte';
	import type { Report } from '$lib/types';

	// slimmed-down version of /check: same SSE stream, but chrome-free chrome
	// (no nav, no footer, no readme theater) so it sits nicely in an iframe.
	let stageKey = $state<string | null>(null);
	let stageIdx = $state(0);
	let stageTotal = $state(8);
	let report = $state<Report | null>(null);
	let failed = $state<string | null>(null);
	let es: EventSource | null = null;

	const repoParam = $derived(page.url.searchParams.get('repo') ?? '');
	const pct = $derived(Math.min(100, Math.round((stageIdx / stageTotal) * 100)));
	const stageLabel = $derived(stageKey ? (R.stageLabels[stageKey] ?? stageKey) : null);
	const fullUrl = $derived(`/check${page.url.search}`);

	async function startCheck() {
		es?.close();
		stageKey = null;
		stageIdx = 0;
		report = null;
		failed = null;

		es = new EventSource(`/api/check-stream${page.url.search}`);
		es.onmessage = (e) => {
			let m: any;
			try {
				m = JSON.parse(e.data);
			} catch {
				return;
			}
			if (m.type === 'stage') {
				stageKey = m.key;
				stageIdx = m.i;
				stageTotal = m.n;
			} else if (m.type === 'report') {
				report = m.report;
				es?.close();
			} else if (m.type === 'failed') {
				failed = m.message;
				es?.close();
			}
		};
		es.onerror = () => {
			if (!report && !failed) failed = 'connection dropped mid-check';
			es?.close();
		};
	}

	onMount(() => {
		if (repoParam.trim()) startCheck();
		return () => es?.close();
	});
</script>

<svelte:head>
	<!-- embedded content should never be indexed directly -->
	<meta name="robots" content="noindex" />
	<!-- any link inside the iframe (e.g. "edit details") opens in a new tab -->
	<base target="_blank" />
</svelte:head>

<main class="embed">
	{#if !repoParam.trim()}
		<div class="notice">{E.missingRepo}</div>
	{:else}
		<noscript>
			<div class="notice">{R.noJsHint}</div>
		</noscript>

		{#if failed}
			<section class="card">
				<h1 style="font-size:22px">{R.noRepoErrorTitle}</h1>
				<p class="hint" style="margin:8px 0 0">{R.noRepoErrorHint}</p>
				<p class="hint" style="word-break:break-all">{repoParam} — {failed}</p>
			</section>
		{:else if !report}
			<section class="card embed-loading">
				<div class="spinner" aria-hidden="true"></div>
				<h1 style="font-size:20px">{R.checking}</h1>
				<p class="hint" style="word-break:break-all;margin:4px 0 12px">{repoParam}</p>
				<p class="inspectstage" style="margin:0 0 8px">
					<span>{stageLabel ?? R.terminalEmpty}</span>
					<span class="hint" style="margin:0">{stageIdx}/{stageTotal} · {pct}%</span>
				</p>
				<div
					class="progress"
					role="progressbar"
					aria-valuenow={pct}
					aria-valuemin={0}
					aria-valuemax={100}
				>
					<div class="fill" style="width:{pct}%"></div>
				</div>
			</section>
		{:else}
			<ReportView
				{report}
				searchParams={page.url.searchParams.toString()}
				onRecheck={startCheck}
				embed
			/>
			<p class="embed-outlink">
				<a href={fullUrl} target="_blank" rel="noopener noreferrer">{E.openFull}</a>
			</p>
		{/if}
	{/if}
</main>
