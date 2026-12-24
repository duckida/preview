<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { report as R } from '$lib/strings';
	import ReportView from '$lib/components/ReportView.svelte';
	import type { Report } from '$lib/types';

	let stageKey = $state<string | null>(null);
	let stageIdx = $state(0);
	let stageTotal = $state(7);
	let logLines = $state<string[]>([]);
	let report = $state<Report | null>(null);
	let failed = $state<string | null>(null);

	let es: EventSource | null = null;

	async function startCheck() {
		es?.close();
		stageKey = null;
		stageIdx = 0;
		logLines = [];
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
			} else if (m.type === 'log') {
				logLines = [...logLines, m.line];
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
		startCheck();
		return () => es?.close();
	});

	const pct = $derived(Math.min(100, Math.round((stageIdx / stageTotal) * 100)));
	const stageLabel = $derived(stageKey ? (R.stageLabels[stageKey] ?? stageKey) : null);
	const repoParam = $derived(page.url.searchParams.get('repo') ?? '');
</script>

<noscript>
	<div class="notice" style="margin-top:16px">{R.noJsHint}</div>
</noscript>

{#if failed}
	<section class="card" style="margin-top:14px">
		<h1 style="font-size:26px">{R.noRepoErrorTitle}</h1>
		<p class="hint" style="margin:8px 0 0">{R.noRepoErrorHint}</p>
		<p class="hint" style="word-break:break-all">{repoParam} — {failed}</p>
		<a class="btn" style="margin-top:14px" href="/?{page.url.searchParams.toString()}">{R.back}</a>
	</section>
{:else if !report}
	<section class="card" style="margin-top:24px">
		<h1 style="font-size:26px;transform:rotate(-0.5deg)">{R.checking}</h1>
		<p class="hint" style="word-break:break-all;margin:4px 0 14px">{repoParam}</p>

		<div class="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
			<div class="fill" style="width:{pct}%"></div>
		</div>
		<p style="margin:8px 0 0;font-weight:700">
			{stageLabel ?? R.terminalEmpty}
			<span class="hint" style="font-weight:400">({stageIdx}/{stageTotal} · {pct}%)</span>
		</p>

		<details class="devterm" open={logLines.length > 0 && logLines.length < 3}>
			<summary>› {R.terminal}</summary>
			<div class="pane">
				{#if logLines.length === 0}
					<span class="ln" style="opacity:.5">{R.terminalEmpty}</span>
				{/if}
				{#each logLines as line, i (i)}
					<div class="ln">{line}</div>
				{/each}
			</div>
		</details>
	</section>
{:else}
	<ReportView
		{report}
		searchParams={page.url.searchParams.toString()}
		onRecheck={startCheck}
		debugLines={logLines}
	/>
{/if}
