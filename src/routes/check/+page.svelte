<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { report as R } from '$lib/strings';
	import ReportView from '$lib/components/ReportView.svelte';
	import type { Report } from '$lib/types';

	let stageKey = $state<string | null>(null);
	let stageIdx = $state(0);
	let stageTotal = $state(8);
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
		readmeFile = null;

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
			} else if (m.type === 'readme') {
				if (Array.isArray(m.lines)) {
					readmeFile = {
						name: typeof m.name === 'string' ? m.name : 'README.md',
						lines: m.lines.filter((l: unknown) => typeof l === 'string')
					};
				}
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

	// decorative sample README that scrolls under the magnifier until the real one streams in
	type ReadmeSeg = { c?: string; t: string };
	const readmeSample: ReadmeSeg[][] = [
		[{ c: 'mdh', t: '# ' }, { c: 'mdht', t: 'Neopixel Name Badge' }],
		[],
		[{ t: 'A PCB badge that spells my name in' }],
		[{ t: 'WS2812B LEDs, driven by an ' }, { c: 'mdn', t: 'ATtiny85' }, { t: '.' }],
		[],
		[{ c: 'mdh', t: '## ' }, { c: 'mdht', t: 'How it works' }],
		[],
		[{ c: 'mdl', t: '- ' }, { t: 'MCU bit-bangs the LED data line' }],
		[{ c: 'mdl', t: '- ' }, { t: '800kHz protocol, ' }, { c: 'mdn', t: '12' }, { t: ' LEDs chained' }],
		[{ c: 'mdl', t: '- ' }, { t: 'coin-cell powered, ~' }, { c: 'mdn', t: '6h' }, { t: ' runtime' }],
		[],
		[{ c: 'mdh', t: '## ' }, { c: 'mdht', t: 'Building' }],
		[],
		[{ c: 'mdl', t: '1. ' }, { t: 'order the PCB from the ./pcb folder' }],
		[{ c: 'mdl', t: '2. ' }, { t: 'flash firmware.ino with avrdude' }],
		[{ c: 'mdl', t: '3. ' }, { t: 'solder caps close to VCC!' }],
		[],
		[{ t: 'demo: ' }, { c: 'mdu', t: 'https://youtu.be/dQw4w9WgXcQ' }],
		[],
		[{ c: 'mdc', t: 'made for hack club <3' }]
	];

	// the repo's actual README, streamed from the server once fetched
	let readmeFile = $state<{ name: string; lines: string[] } | null>(null);

	// light markdown-ish highlighting for real readme lines
	function linkify(text: string): ReadmeSeg[] {
		const parts: ReadmeSeg[] = [];
		let rest = text;
		const rx = /(https?:\/\/[^\s)]+)/;
		for (;;) {
			const m = rx.exec(rest);
			if (!m) {
				if (rest) parts.push({ t: rest });
				return parts;
			}
			if (m.index) parts.push({ t: rest.slice(0, m.index) });
			parts.push({ c: 'mdu', t: m[1] });
			rest = rest.slice(m.index + m[1].length);
		}
	}
	function readmeSegs(line: string): ReadmeSeg[] {
		const h = /^(#{1,6}\s+)(.*)$/.exec(line);
		if (h) return [{ c: 'mdh', t: h[1] }, { c: 'mdht', t: h[2] }];
		const l = /^(\s*(?:[-*+]|\d+\.)\s+)(.*)$/.exec(line);
		if (l) return [{ c: 'mdl', t: l[1] }, ...linkify(l[2])];
		return linkify(line);
	}

	const displayLines = $derived(readmeFile ? readmeFile.lines.map(readmeSegs) : readmeSample);
	const docKey = $derived(readmeFile?.name ?? 'sample');
	const docName = $derived(readmeFile?.name.split('/').pop() ?? R.inspectSampleFile);
</script>

<noscript>
	<div class="notice" style="margin-top:16px">{R.noJsHint}</div>
</noscript>

{#if failed}
	<section class="card" style="margin-top:14px">
		<h1 style="font-size:26px">{R.noRepoErrorTitle}</h1>
		<p class="hint" style="margin:8px 0 0">{R.noRepoErrorHint}</p>
		<p class="hint" style="word-break:break-all">{repoParam} — {failed}</p>
		<hc-button variant="secondary" size="sm" href="/?{page.url.searchParams.toString()}">{R.back}</hc-button>
	</section>
{:else if !report}
	{#snippet readmeHalf()}
		<div class="ihalf">
			{#each displayLines as line}
				<div class="iln">{#each line as seg}{#if seg.c}<span class={seg.c}>{seg.t}</span>{:else}{seg.t}{/if}{/each}{#if line.length === 0}&nbsp;{/if}</div>
			{/each}
		</div>
	{/snippet}

	<section class="card inspect" style="margin-top:24px">
		<h1 style="font-size:26px">{R.checking}</h1>
		<p class="hint" style="word-break:break-all;margin:4px 0 16px">{repoParam}</p>

		<div class="inspectwin" aria-hidden="true">
			<div class="iclip">
				<span class="itab">{docName}</span>
				{#key docKey}
					<div class="iscroll">
						{@render readmeHalf()}
						{@render readmeHalf()}
					</div>
				{/key}
			</div>
			<div class="ilens">
				<div class="ibob">
					<div class="iglass">
						<div class="imag">
							{#key docKey}
								<div class="iscroll">
									{@render readmeHalf()}
									{@render readmeHalf()}
								</div>
							{/key}
						</div>
					</div>
				</div>
			</div>
		</div>

		<p class="inspectstage">
			<span>{stageLabel ?? R.terminalEmpty}</span>
			<span class="hint" style="margin:0">{stageIdx}/{stageTotal} · {pct}%</span>
		</p>
		<div class="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
			<div class="fill" style="width:{pct}%"></div>
		</div>

		<details class="devterm" open={logLines.length > 0 && logLines.length < 3}>
			<summary>{R.terminal}</summary>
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
