<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { report as R, hoursText } from '$lib/strings';
	import type { PageData } from './$types';
	import type { CheckResult, CheckGroup } from '$lib/types';

	let { data }: { data: PageData } = $props();

	let rechecking = $state(false);
	let showShipNote = $state(false);

	const GROUP_ORDER: CheckGroup[] = ['repo', 'readme', 'demo', 'hardware', 'software', 'hackatime', 'ysws'];

	let grouped = $derived.by(() => {
		if (data.failed) return [];
		const map = new Map<CheckGroup, CheckResult[]>();
		for (const c of data.report.checks) {
			if (!map.has(c.group)) map.set(c.group, []);
			map.get(c.group)!.push(c);
		}
		return GROUP_ORDER.filter((g) => map.has(g)).map((g) => ({ group: g, items: map.get(g)! }));
	});

	let report = $derived(data.failed ? null : data.report);
	let metaBits = $derived(
		report
			? [
					report.meta.repoLabel,
					report.meta.type,
					report.meta.hackatimeProjects.length ? report.meta.hackatimeProjects.join(', ') : null,
					report.meta.ysws?.name ?? null
				].filter(Boolean)
			: []
	);
	let canShip = $derived(!!report?.meta.ysws?.shipsFromPreview);

	const headlines = {
		ready: R.headlineReady,
		almost: R.headlineAlmost,
		'needs-work': R.headlineNeedsWork,
	} as const;
	const sublines = {
		ready: R.sublineReady,
		almost: R.sublineAlmost,
		'needs-work': R.sublineNeedsWork,
	} as const;
	const statusIcon = { ready: '✓', almost: '~', 'needs-work': '!' } as const;

	async function recheck() {
		rechecking = true;
		try {
			await invalidateAll();
		} finally {
			rechecking = false;
		}
	}
</script>

{#if data.failed}
	<section class="card" style="margin-top:14px">
		<h1 style="font-size:26px">{R.noRepoErrorTitle}</h1>
		<p class="hint" style="margin:8px 0 0">{R.noRepoErrorHint}</p>
		<p class="hint" style="word-break:break-all">{data.repoUrl} — {data.reason}</p>
		<a class="btn" style="margin-top:14px" href="/">{R.back}</a>
	</section>
{:else if report}
	<header style="margin:6px 0 2px;display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap">
		<p style="margin:0;font-size:15px;color:var(--ink-soft)">
			{#each metaBits as bit, i}{#if i > 0}<span style="margin:0 6px">·</span>{/if}{bit}{/each}
		</p>
		<div style="display:flex;gap:10px">
			<a class="btn small" href="/">{R.editInputs}</a>
			<button class="btn small" onclick={recheck} disabled={rechecking}>
				{rechecking ? '…' : `⟳ ${R.recheck}`}
			</button>
		</div>
	</header>

	<div class="statusline">
		<div class="statuscircle {report.status}">{statusIcon[report.status]}</div>
		<div>
			<h1 style="font-size:32px">{headlines[report.status]}</h1>
			<p style="margin:2px 0 0;color:var(--ink-soft)">{sublines[report.status]}</p>
		</div>
	</div>

	<div class="reportgrid" style="margin-top:18px">
		<aside>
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
				<button class="btn primary" style="margin-top:16px;width:100%" onclick={() => (showShipNote = !showShipNote)}>
					{R.shipButton(report.meta.ysws.name)}
				</button>
				{#if showShipNote}
					<p class="notice" style="margin-top:10px">{R.shipPlaceholder}</p>
				{/if}
			{/if}
		</aside>

		<section>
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
					<div class="k">{R.stats.size}</div>
					<div class="v">{report.stats.sizeMB}<span style="font-size:14px"> MB</span></div>
				</div>
				<div class="stat">
					<div class="k">{R.stats.readmeWords}</div>
					<div class="v">{report.stats.readmeWords ?? '—'}</div>
				</div>
				{#if report.stats.hoursLogged}
					<div class="stat">
						<div class="k">{R.stats.hours}</div>
						<div class="v">{report.stats.hoursLogged}</div>
					</div>
				{/if}
				<div class="stat">
					<div class="k">{R.stats.checksPassed}</div>
					<div class="v">{report.stats.checksPassed}</div>
				</div>
			</div>

			{#each grouped as section}
				<h2 class="sectionhead">{R.sections[section.group] ?? section.group}</h2>
				<div class="flaglist">
					{#each section.items as c (c.id)}
						<div class="flag {c.severity}">
							<span class="chip">{R.severityLabels[c.severity]}</span>
							<div class="body">
								<div class="t">{c.title}</div>
								{#if c.detail}<div class="d">{c.detail}</div>{/if}
								{#if c.fix}<div class="fix">→ {c.fix}</div>{/if}
							</div>
						</div>
					{/each}
				</div>
			{/each}
		</section>
	</div>

	<!-- keep the current url handy for share/bookmark -->
	<p class="footer" style="word-break:break-all">{page.url.href}</p>
{/if}
