<script lang="ts">
	import { page } from '$app/state';
	import { home } from '$lib/strings';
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
	<section class="home-hero">
		<h1>{home.heroTitle}</h1>
	</section>

	{#if data.hkNotice}
		<p class="notice">hackatime: {data.hkNotice}</p>
	{/if}

	<form method="get" action="/check" class="homeform">
		<div class="homeform-row row-2">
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
		</div>

		<div class="homeform-row row-3">
			<div class="home-ctl">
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
			</div>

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

			<div class="home-ctl">
				<hc-button type="submit" arrow>{home.submit}</hc-button>
			</div>
		</div>

		{#if data.hackatime.state === 'configured-logged-out'}
			<p class="hint home-hk-optional" style="text-align:center">
				{home.hackatimeOptional}
				<a href="/auth/hackatime?next=/">{home.hackatimeConnect}</a>
			</p>
		{/if}
	</form>

	<section class="home-how">
		<h2>{home.howItWorksTitle}</h2>
		<ol>
			{#each home.howItWorks as step}
				<li>{step}</li>
			{/each}
		</ol>
	</section>
</main>