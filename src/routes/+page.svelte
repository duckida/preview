<script lang="ts">
	import { page } from '$app/state';
	import { home, footer } from '$lib/strings';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	// prefill from the url (arriving via "edit inputs" on the report page)
	const q = page.url.searchParams;
	let repoValue = $state(q.get('repo') ?? '');
	let demoValue = $state(q.get('demo') ?? '');
	let typeValue = $state(q.get('type') === 'hardware' ? 'hardware' : 'software');
	let selectedHk = $state<string[]>(q.getAll('hk'));
</script>

<main class="home">
	<div class="home-split">
		<hc-section tone="wash" bleed class="home-side">
			<div class="home-intro">
				<hc-heading level={1} size="display" class="home-title">{home.heroTitle}</hc-heading>
				<p class="home-tag">
					<hc-gradient-text variant="rainbow">{home.heroTagLead}</hc-gradient-text>
					{home.heroTag}
				</p>

				<ol class="home-steps">
					{#each home.steps as step, i}
						<li class="home-step">
							<div class="home-step-head">
								<span class="stepnum" aria-hidden="true">{i + 1}</span>
								<span class="steptext">{step}</span>
							</div>
							{#if i === 0}
								<!-- hand-drawn arrow: "add your project details" → the form -->
								<svg
									class="step-arrow"
									viewBox="0 0 150 56"
									fill="none"
									aria-hidden="true"
								>
									<path
										d="M5 46 C 45 16, 90 8, 140 22"
										stroke="currentColor"
										stroke-width="4"
										stroke-linecap="round"
									/>
									<path
										d="M129 12 L 140 22 L 126.5 25.5"
										stroke="currentColor"
										stroke-width="4"
										stroke-linecap="round"
										stroke-linejoin="round"
									/>
								</svg>
							{:else}
								<!-- the real report, dark + light -->
								<div
									class="stepshot"
									role="img"
									aria-label="example of the personalized checklist report"
								>
									<img class="shot-dark" src="/step-checklist-dark.png" alt="" />
									<img class="shot-light" src="/step-checklist-light.png" alt="" />
								</div>
							{/if}
						</li>
					{/each}
				</ol>
			</div>

			<p class="home-integrate">
				{home.integratePrompt}
				<a href="/integrate">{home.integrateLink}</a>{home.integrateSuffix}
			</p>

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
		</hc-section>

		<div class="home-main">
			{#if data.hkNotice}
				<p class="notice">hackatime: {data.hkNotice}</p>
			{/if}

			<form method="get" action="/check" class="homeform">
				<input
					class="input home-input"
					name="repo"
					placeholder={home.repoPlaceholder}
					required
					autocomplete="off"
					aria-label={home.repoLabel}
					title={home.repoHint}
					bind:value={repoValue}
				/>
				<input
					class="input home-input"
					name="demo"
					placeholder={home.demoPlaceholder}
					autocomplete="off"
					aria-label={home.demoLabel}
					title={home.demoHint}
					bind:value={demoValue}
				/>

				{#if data.hackatime.state === 'connected'}
					<details class="detailsbox home-hk">
						<summary>
							{selectedHk.length
								? home.hackatimeSelected(selectedHk.length)
								: home.hackatimeLabel}
						</summary>
						<div class="dropdown">
							{#if data.hackatime.projects.length === 0}
								<p class="hint" style="padding:6px 0">{home.hackatimeProjectsNone}</p>
							{/if}
							{#each data.hackatime.projects as p}
								<label class="row-check">
									<input
										type="checkbox"
										name="hk"
										value={p.name}
										checked={selectedHk.includes(p.name)}
										onchange={(e) => {
											const el = e.currentTarget;
											selectedHk = el.checked
												? [...selectedHk, el.value]
												: selectedHk.filter((n) => n !== el.value);
										}}
									/>
									{p.name}
									<span class="hint" style="margin:0 0 0 auto">
										{(p.totalSeconds / 3600).toFixed(1)}h
									</span>
								</label>
							{/each}
							<div class="hk-foot">
								{#if data.hackatime.username}connected as @{data.hackatime.username} · {/if}<a
									href="/auth/signout">{home.hackatimeDisconnect}</a
								>
							</div>
						</div>
					</details>
				{:else if data.hackatime.state === 'configured-logged-out'}
					<hc-button variant="secondary" href="/auth/hackatime?next=/">
						{home.hackatimeConnect}
					</hc-button>
				{:else}
					<p class="home-hk-off">{home.hackatimeNotConfigured}</p>
				{/if}

				<!-- ysws picker hidden for now — not ready yet. to bring it back, restore
				     the yswsValue state in the script and this select:
				<select
					class="input home-input home-select"
					name="ysws"
					aria-label={home.yswsLabel}
					title={home.yswsHint}
					bind:value={yswsValue}
				>
					<option value="">{home.yswsLabel}</option>
					{#each data.yswsPrograms as p}
						<option value={p.id}>{p.name}</option>
					{/each}
				</select>
				-->

				<div class="segmented home-seg">
					<label>
						<input type="radio" name="type" value="hardware" bind:group={typeValue} />
						{home.typeHardware}
					</label>
					<label>
						<input type="radio" name="type" value="software" bind:group={typeValue} />
						{home.typeSoftware}
					</label>
				</div>

				<hc-button type="submit" arrow class="home-go-btn">{home.submit}</hc-button>
			</form>

			{#if data.hackatime.state === 'configured-logged-out'}
				<p class="hint home-hk-optional" style="text-align:center">
					{home.hackatimeOptional}
					<a href="/auth/hackatime?next=/">{home.hackatimeConnect}</a>
				</p>
			{/if}
		</div>
	</div>
</main>
