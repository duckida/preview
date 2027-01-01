<script lang="ts">
	import { report as R } from '$lib/strings';
	import type { Report, CheckResult, CheckGroup } from '$lib/types';

	let {
		report,
		searchParams,
		onRecheck,
		debugLines = [],
		embed = false
	}: {
		report: Report;
		searchParams: string;
		onRecheck: () => void;
		debugLines?: string[];
		/** iframe mode: no "edit details" link, next-steps card stacked on top */
		embed?: boolean;
	} = $props();

	const GROUP_ORDER: CheckGroup[] = ['repo', 'readme', 'demo', 'hardware', 'software', 'hackatime', 'ysws'];

	let rechecking = $state(false);
	let showShipNote = $state(false);

	let grouped = $derived.by(() => {
		const map = new Map<CheckGroup, CheckResult[]>();
		for (const c of report.checks) {
			if (!map.has(c.group)) map.set(c.group, []);
			map.get(c.group)!.push(c);
		}
		return GROUP_ORDER.filter((g) => map.has(g)).map((g) => ({ group: g, items: map.get(g)! }));
	});

	const headlines = {
		ready: R.headlineReady,
		almost: R.headlineAlmost,
		'needs-work': R.headlineNeedsWork
	} as const;
	const sublines = {
		ready: R.sublineReady,
		almost: R.sublineAlmost,
		'needs-work': R.sublineNeedsWork
	} as const;
	const statusIcon = {
		ready: '/status-ready.svg',
		almost: '/status-almost.svg',
		'needs-work': '/status-needs-work.svg'
	} as const;

	let metaBits = $derived(
		[
			report.meta.repoLabel,
			report.meta.type,
			report.meta.hackatimeProjects.length ? report.meta.hackatimeProjects.join(', ') : null,
			report.meta.ysws?.name ?? null
		].filter(Boolean)
	);
	let canShip = $derived(!!report.meta.ysws?.shipsFromPreview);

	let nextSteps = $derived(
		[
			...report.checks.filter((c) => c.severity === 'fail'),
			...report.checks.filter((c) => c.severity === 'warn')
		].filter((c) => !!c.fix)
	);

	// embed mode: fails and passes are split out of the grouped list
	let embedFails = $derived(report.checks.filter((c) => c.severity === 'fail'));
	let embedPasses = $derived(report.checks.filter((c) => c.severity === 'pass'));

	async function recheck() {
		rechecking = true;
		try {
			await onRecheck();
		} finally {
			rechecking = false;
		}
	}
</script>

<header style="margin:6px 0 2px;display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap">
	<p style="margin:0;font-size:15px;color:var(--ink-soft)">
		{#each metaBits as bit, i (i)}{#if i > 0}<span style="margin:0 6px">·</span>{/if}{bit}{/each}
	</p>
	<div style="display:flex;gap:10px">
		{#if !embed}
			<hc-button variant="secondary" size="sm" href="/?{searchParams}">{R.editInputs}</hc-button>
		{/if}
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<hc-button
			variant="secondary"
			size="sm"
			role="button"
			tabindex="-1"
			onclick={recheck}
			disabled={rechecking}
		>
			{rechecking ? '…' : `⟳ ${R.recheck}`}
		</hc-button>
	</div>
</header>

<div class="statusline">
	<div class="statuscircle {report.status}">
		<img src={statusIcon[report.status]} alt={headlines[report.status]} />
	</div>
	<div>
		<h1 style="font-size:32px">{headlines[report.status]}</h1>
		<p style="margin:2px 0 0;color:var(--ink-soft)">{sublines[report.status]}</p>
	</div>
</div>

{#snippet flagRow(c: CheckResult, compact: boolean = false)}
	<div class={['flag', c.severity, compact && 'compact']}>
		<span class="chip">{R.severityLabels[c.severity]}</span>
		<div class="body">
			<div class="t">{c.title}</div>
			{#if !compact && c.detail}<div class="d">{c.detail}</div>{/if}
			{#if c.fix}
				<div class="fix">
					→ {c.fix}
					{#if c.fixItems?.length}
						<ul class="fixlist">
							{#each c.fixItems as item (item)}
								<li>{item}</li>
							{/each}
						</ul>
					{/if}
				</div>
			{/if}
		</div>
	</div>
{/snippet}

{#snippet statsRow()}
	<div class="stats">
		<div class="stat">
			<div class="k">{R.stats.commits}</div>
			<div class="v">{report.stats.commitsDisplay}</div>
		</div>
		<div class="stat">
			<div class="k">{R.stats.files}</div>
			<div class="v">{report.stats.files}</div>
		</div>
		<div class="stat">
			<div class="k">{R.stats.hours}</div>
			<div class="v">{report.stats.hoursLogged ?? '—'}</div>
		</div>
		<div class="stat">
			<div class="k">{R.stats.checksPassed}</div>
			<div class="v">{report.stats.checksPassed}</div>
		</div>
	</div>
{/snippet}

{#snippet nextStepsCard()}
	<aside class="rail nextsteps card wobble2">
		<h2 class="sectionhead" style="margin-top:0">{R.nextSteps}</h2>
		<ol class="steps">
			{#each nextSteps as s (s.id)}
					<li class="step {s.severity}">
						<div class="t">{s.step ?? s.title}</div>
						{#if s.fix}<div class="d">{s.fix}</div>{/if}
						{#if s.fixItems?.length}
							<ul class="fixlist">
								{#each s.fixItems as item (item)}
									<li>{item}</li>
								{/each}
							</ul>
						{/if}
					</li>
				{/each}

				<li class="step ship">
					<div class="t">{R.shipStep}</div>
					{#if R.shipNotes.length > 0}
						<div class="d">{R.shipNotesIntro}</div>
					{/if}
					<ul class="fixlist">
						{#each R.shipNotes as note (note)}
							<li>{note}</li>
						{/each}
					</ul>
				</li>
			</ol>
	</aside>
{/snippet}

{#if embed}
	<!-- embed layout: next steps on the left, compact fails on the right
	     with smaller passes underneath; stats + project card at the bottom -->
	<div class="embedgrid" style="margin-top:18px">
		{@render nextStepsCard()}

		<section>
			{#if embedFails.length > 0}
				<h2 class="sectionhead" style="margin-top:0">{R.embedFixesTitle}</h2>
				<div class="flaglist">
					{#each embedFails as c (c.id)}
						{@render flagRow(c, true)}
					{/each}
				</div>
			{/if}
			{#if embedPasses.length > 0}
				<h2 class="sectionhead embed-passhead">{R.embedPassesTitle}</h2>
				<div class="flaglist embed-passlist">
					{#each embedPasses as c (c.id)}
						{@render flagRow(c, true)}
					{/each}
				</div>
			{/if}
		</section>
	</div>
{:else}
	<div class="report3" style="margin-top:18px">
		<aside class="rail">
			<div class="projectcard">
				{#if report.screenshotDataUrl}
					<img src={report.screenshotDataUrl} alt={report.projectName} />
				{:else}
					<div class="noimg">no image found in the repo yet —<br />add a screenshot or photo!</div>
				{/if}
				<h2>{report.projectName}</h2>
				<p class="hours" style="margin:6px 0 0">
					{#if report.stats.hoursLogged}
						<strong>{report.stats.hoursLogged}</strong> logged ({R.hoursSourceHackatime})
					{:else}
						hours: link hackatime to show
					{/if}
				</p>
			</div>

			{#if canShip && report.meta.ysws}
				<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
				<hc-button
					style="margin-top:16px;width:100%"
					role="button"
					tabindex="-1"
					arrow
					onclick={() => (showShipNote = !showShipNote)}
				>
					{R.shipButton(report.meta.ysws.name)}
				</hc-button>
				{#if showShipNote}
					<p class="notice" style="margin-top:10px">{R.shipPlaceholder}</p>
				{/if}
			{/if}
		</aside>

		<section>
			{@render statsRow()}

			{#each grouped as section (section.group)}
				<h2 class="sectionhead">{R.sections[section.group] ?? section.group}</h2>
				<div class="flaglist">
					{#each section.items as c (c.id)}
						{@render flagRow(c)}
					{/each}
				</div>
			{/each}
		</section>

		{@render nextStepsCard()}
	</div>
{/if}

{#if debugLines.length > 0}
	<details class="devterm" style="margin-top:28px">
		<summary>{R.debugLogs}</summary>
		<div class="pane">
			{#each debugLines as line, i (i)}
				<div class="ln">{line}</div>
			{/each}
		</div>
	</details>
{/if}
