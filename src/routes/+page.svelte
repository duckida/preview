<script lang="ts">
	import { home } from '$lib/strings';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let submitting = $state(false);
	let selectedHk = $state<string[]>([]);
</script>

{#if submitting}
	<div class="loadingoverlay">
		<div>
			<div class="spinner"></div>
			<p style="margin-top:16px;font-weight:700">{home.loading}</p>
			<p class="hint">{home.loadingHint}</p>
		</div>
	</div>
{:else}
	<main>
		<section class="hero card" style="margin-top:14px">
			<h1 style="font-size:44px;transform:rotate(-1deg)">{home.heroTitle}</h1>
			<p style="max-width:46ch;margin:8px 0 0">{home.heroLead}</p>
		</section>

		{#if data.hkNotice}
			<p class="notice">hackatime: {data.hkNotice}</p>
		{/if}

		<form
			method="get"
			action="/check"
			class="card wobble"
			style="margin-top:20px"
			onsubmit={() => (submitting = true)}
		>
			<label class="field">
				<span>{home.repoLabel}</span>
				<input
					class="input"
					name="repo"
					placeholder={home.repoPlaceholder}
					required
					autocomplete="off"
				/>
				<span class="hint">{home.repoHint}</span>
			</label>

			<label class="field">
				<span>{home.demoLabel}</span>
				<input class="input" name="demo" placeholder={home.demoPlaceholder} autocomplete="off" />
				<span class="hint">{home.demoHint}</span>
			</label>

			<div style="display:flex;gap:26px;flex-wrap:wrap;align-items:flex-end">
				<div class="field" style="margin-bottom:0">
					<span style="display:block;font-size:14px;font-weight:600;margin-bottom:6px"
						>{home.typeLabel}</span
					>
					<div class="segmented">
						<label>
							<input type="radio" name="type" value="hardware" />
							{home.typeHardware}
						</label>
						<label>
							<input type="radio" name="type" value="software" checked />
							{home.typeSoftware}
						</label>
					</div>
				</div>

				<label class="field" style="margin-bottom:0;min-width:240px">
					<span>{home.yswsLabel}</span>
					<select class="input" name="ysws">
						<option value="">{home.yswsNone}</option>
						{#each data.yswsPrograms as p}
							<option value={p.id}>{p.name}</option>
						{/each}
					</select>
					<span class="hint">{home.yswsHint}</span>
				</label>

				<div class="field" style="margin-bottom:0;min-width:260px">
					<span style="display:block;font-size:14px;font-weight:600;margin-bottom:6px"
						>{home.hackatimeLabel}</span
					>
					{#if data.hackatime.state === 'connected'}
						<details class="detailsbox">
							<summary>
								{selectedHk.length
									? home.hackatimeSelected(selectedHk.length)
									: home.hackatimePickNone}
							</summary>
							{#if data.hackatime.projects.length === 0}
								<p class="hint" style="padding:6px 0">{home.hackatimeProjectsNone}</p>
							{/if}
							{#each data.hackatime.projects as p}
								<label class="row-check">
									<input
										type="checkbox"
										name="hk"
										value={p.name}
										onchange={(e) => {
											const el = e.currentTarget;
											selectedHk = el.checked
												? [...selectedHk, el.value]
												: selectedHk.filter((n) => n !== el.value);
										}}
									/>
									{p.name}
									<span class="hint" style="margin:0 0 0 auto"
										>{(p.totalSeconds / 3600).toFixed(1)}h</span
									>
								</label>
							{/each}
						</details>
						<span class="hint"
							>{#if data.hackatime.username}{home.hackatimeConnected({
									username: data.hackatime.username
								})} ·
							{/if}<a href="/auth/signout">{home.hackatimeDisconnect}</a></span
						>
					{:else if data.hackatime.state === 'configured-logged-out'}
						<a class="btn small" href="/auth/hackatime?next=/">{home.hackatimeConnect}</a>
						<span class="hint">{home.hackatimeHint}</span>
					{:else}
						<span class="hint">{home.hackatimeNotConfigured}</span>
					{/if}
				</div>
			</div>

			<div style="text-align:center;margin-top:26px">
				<button class="btn primary" type="submit" style="font-size:22px;padding:10px 44px"
					>{home.submit}</button
				>
			</div>
		</form>

		<section class="card wobble2" style="margin-top:28px">
			<h2 style="font-size:20px;transform:rotate(-0.5deg)">{home.howItWorksTitle}</h2>
			<ol style="margin:10px 0 4px;padding-left:22px">
				{#each home.howItWorks as step}
					<li style="margin:6px 0">{step}</li>
				{/each}
			</ol>
		</section>
	</main>
{/if}
