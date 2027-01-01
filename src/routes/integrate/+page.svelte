<script lang="ts">
	import { integrate as S } from '$lib/strings';

	let copiedKey = $state<string | null>(null);
	let copyTimer: ReturnType<typeof setTimeout> | undefined;

	const iframeSnippet = `<iframe src="${S.embedUrlPlaceholder}" width="100%" height="900" style="border:0" loading="lazy"></iframe>`;

	async function copy(key: string, text: string) {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			// clipboard api unavailable (very old browser / permissions) — fall back to selection
			const ta = document.createElement('textarea');
			ta.value = text;
			document.body.appendChild(ta);
			ta.select();
			document.execCommand('copy');
			ta.remove();
		}
		copiedKey = key;
		clearTimeout(copyTimer);
		copyTimer = setTimeout(() => (copiedKey = null), 1600);
	}
</script>

<svelte:head>
	<title>integrate · preview</title>
</svelte:head>

<main>
	<hc-section tone="wash" class="int-hero">
		<h1 class="int-title">
			{S.titleLead}
			<hc-gradient-text variant="rainbow">{S.titleAccent}</hc-gradient-text>
		</h1>
		<p class="int-tag">{S.tag}</p>

	<ol class="int-flow">
		{#each S.steps as step, i}
			<li class={['int-card', 'card', i === 0 && 'wobble', i === 2 && 'wobble2']}>
				{#if i === 1}
					<!-- the real report, dark + light -->
					<div class="stepshot int-shot" role="img" aria-label="example of the preview checklist report">
						<img class="shot-dark" src="/step-checklist-dark.png" alt="" />
						<img class="shot-light" src="/step-checklist-light.png" alt="" />
					</div>
				{:else if i === 2}
					<!-- reuses the excalidraw "ready" status icon -->
					<div class="int-icon" aria-hidden="true">
						<img src="/status-ready.svg" alt="" />
					</div>
				{:else}
					<!-- the real YSWS submission platform -->
					<div class="stepshot int-shot int-platform" role="img" aria-label={S.platformShotAlt}>
						<img src="/ysws-platform.jpg" alt="" />
					</div>
				{/if}
				<h2 class="int-card-title">{step.title}</h2>
				<p class="int-card-d">{step.d}</p>
			</li>
			{#if i < S.steps.length - 1}
				<!-- hand-drawn arrow between the cards (rotates down on mobile) -->
				<li class="int-arrow" aria-hidden="true">
					<svg viewBox="0 0 96 40" fill="none">
						<path
							d="M4 22 C 28 10, 56 8, 86 18"
							stroke="currentColor"
							stroke-width="5"
							stroke-linecap="round"
						/>
						<path
							d="M75 8 L 87 19 L 71.5 23"
							stroke="currentColor"
							stroke-width="5"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</svg>
				</li>
			{/if}
		{/each}
	</ol>

	<div class="int-ctas">
		<hc-button href="#embed" arrow>{S.ctaEmbed}</hc-button>
		<hc-button href="#api" variant="secondary">{S.ctaApi}</hc-button>
	</div>
	</hc-section>

	<hc-section tone="surface" class="int-banded" compact>
	<section id="embed" class="int-section">
		<h2 class="int-h2">{S.embedTitle}</h2>

		<div class="int-embedcols">
			<!-- left: the instructions -->
			<div>
				<p class="int-copy-label">{S.copyUrlLabel}</p>
				<ul class="int-notes">
					{#each S.notes as note}
						<!-- `code` spans in the notes render as inline code -->
						<li>
							{#each note.split(/(`[^`]+`)/g) as seg}
								{#if seg.startsWith('`') && seg.endsWith('`')}<code>{seg.slice(1, -1)}</code
									>{:else}{seg}{/if}
							{/each}
						</li>
					{/each}
					<li>
						{S.customNote.before}
						<a href={S.customNote.userUrl} target="_blank" rel="noopener noreferrer"
							>{S.customNote.user}</a
						>
						{S.customNote.or}
						<a href={S.customNote.channelUrl} target="_blank" rel="noopener noreferrer"
							>{S.customNote.channel}</a
						>
					</li>
				</ul>

				<div class="int-jump-wrap">
					<hc-button href="#example" variant="secondary" size="sm">{S.ctaExample}</hc-button>
				</div>
			</div>

			<!-- right: the copyables -->
			<div class="int-embedcode">
				<button type="button" class="int-urlpill" onclick={() => copy('url', S.embedUrlPlaceholder)}>
					<code>{S.embedUrlPlaceholder}</code>
					<span class={['int-copy-hint', copiedKey === 'url' && 'done']} aria-live="polite"
						>{copiedKey === 'url' ? S.copyUrlCopied : '⧉'}</span
					>
				</button>

				<p class="int-iframe-title">{S.iframeTitle}</p>
				<p class="hint">{S.iframeNote}</p>
				<button
					type="button"
					class="int-urlpill int-snippet"
					onclick={() => copy('iframe', iframeSnippet)}
				>
					<code>{iframeSnippet}</code>
					<span class={['int-copy-hint', copiedKey === 'iframe' && 'done']} aria-live="polite"
						>{copiedKey === 'iframe' ? S.copyUrlCopied : '⧉'}</span
					>
				</button>
			</div>
		</div>
	</section>
	</hc-section>

	<!-- live example, always visible — loading="lazy" keeps it from running
	     the check until it scrolls into view -->
	<hc-section class="int-banded" compact>
		<section id="example" class="int-section int-example">
			<h3 class="int-h3">{S.exampleLabel}</h3>
			<iframe class="int-live" src={S.exampleUrl} title="preview embed example" loading="lazy"
			></iframe>
		</section>
	</hc-section>

	<hc-section tone="surface" class="int-banded" compact>
	<section id="api" class="int-section int-api">
		<img class="int-api-img" src="/api-soon.png" alt="" aria-hidden="true" />
		<div>
			<h2 class="int-h2">
				{S.apiTitle}
				<span class="int-api-badge">{S.apiBadge}</span>
			</h2>
			<p class="int-api-body">{S.apiBody}</p>
			<p class="int-api-body" style="margin-top:10px">
				{S.apiContactBefore}
				<a href={S.customNote.userUrl} target="_blank" rel="noopener noreferrer"
					>{S.customNote.user}</a
				>
				{S.apiContactOr}
				<a href={S.customNote.channelUrl} target="_blank" rel="noopener noreferrer"
					>{S.customNote.channel}</a
				>
			</p>
		</div>
	</section>
	</hc-section>
</main>
