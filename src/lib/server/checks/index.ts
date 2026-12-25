/**
 * the pre-review engine: turns a repo snapshot + user inputs into the
 * friendly checklist a first-pass reviewer would otherwise write by hand.
 */
import { checks as S, report as RS, hoursText } from '$lib/strings';
import type {
	CheckGroup,
	CheckResult,
	CheckSeverity,
	ProjectType,
	RepoSnapshot,
	Report,
	HackatimeProjectInfo,
	Ysws
} from '$lib/types';
import { isRepoUrl } from '../git/parseUrl';
import type { ParsedRepoUrl } from '../git/parseUrl';
import { jevSubtype, SUBTYPE_LABELS } from '../ai/jev';
import { judgeReadme } from '../ai/readmeJudge';
import { inferManifest } from '../ai/manifest';
import { env } from '$env/dynamic/private';

export interface CheckInput {
	snapshot: RepoSnapshot;
	parsed: ParsedRepoUrl;
	type: ProjectType;
	demoUrl: string | null;
	ysws: Ysws | null;
	hackatime: {
		connected: boolean;
		selected: HackatimeProjectInfo[];
	} | null;
	/** progress hooks used by the streaming endpoint (stage key + raw log lines) */
	onStage?: (stage: string) => void;
	onLog?: (line: string) => void;
}

function result(
	id: keyof typeof S,
	group: CheckGroup,
	severity: CheckSeverity,
	vars?: Record<string, unknown>,
	detailSuffix?: string
): CheckResult {
	const s = S[id] as {
		t: string;
		d?: string;
		step?: string;
		fix?: string | ((vars: any) => string);
	};
	const actionable = severity === 'warn' || severity === 'fail';
	return {
		id,
		group,
		severity,
		title: s.t,
		step: actionable ? s.step : undefined,
		detail: s.d && detailSuffix ? `${s.d} · ${detailSuffix}` : (detailSuffix ?? s.d),
		fix: actionable ? (typeof s.fix === 'function' ? s.fix(vars ?? {}) : s.fix) : undefined
	};
}

/* ── file-list classification ─────────────────────────────────────── */

const RX = {
	license: /^(licen[cs]e?|copying|notice)(\.[a-z]+)?$/i,
	gitignore: /^\.gitignore$/i,
	junk: /(^|\/)(node_modules|__pycache__|\.idea|dist|build)\/|(^|\/)(\.DS_Store|Thumbs\.db)$/i,
	secret:
		/(^|\/)(\.env(?!\.(example|sample|template|dist)\b)[^\/]*$|\.env$|.*\.pem$|id_rsa$|credentials\.json$|secrets\.(json|ya?ml|toml)$)/i,
	bom: /(^|\/)bom[\w\- ]*\.(csv|tsv|md|xlsx|ods)$/i,
	pcbSource: /\.(kicad_pro|kicad_pcb|kicad_sch|sch|brd|epro|PrjPcb)$/i,
	schematicSource: /\.(kicad_sch|sch)$/i,
	gerber: /\.(gbr|gtl|gbl|gts|gbs|gto|gbo|gtp|gbp|gm1|gko|drl)$/i,
	mesh3d: /\.(stl|3mf|obj)$/i,
	cadSource: /\.(step|stp|f3d|fcstd|scad)$/i,
	wiring: /wir(ing|e)[^\/]*\.(png|jpe?g|webp|svg|pdf|md)|diagram[^\/]*\.(png|jpe?g|webp|svg|pdf)|\.fzz$/i,
	firmware: /\.(ino|uf2)$|(^|\/)(firmware|fw|src)\/[^\/]*\.(c|cpp|h|hpp|py)$|platformio\.ini$|esphome[^\/]*\.ya?ml$/i,
	journal: /^(journal|devlog|log)\.(md|txt)$/i,
	readmeImageMd: /!\[[^\]]*\]\((?!https?:\/\/[^)]*badge)[^)]+\)/i,
	readmeImageHtml: /<img\b[^>]*\bsrc\s*=\s*["'](?!https?:\/\/[^"']*(?:badge|shields\.io))[^"']+["']/i
};

/* ── demo url classification ──────────────────────────────────────── */

const SLOW_HOSTS = ['streamlit.app', 'onrender.com', 'render.com'];
const VIDEO_HOSTS = ['youtube.com', 'youtu.be', 'vimeo.com', 'loom.com'];
const BAD_VIDEO_HOSTS = ['drive.google.com', 'docs.google.com'];

function hostOf(url: string | null): string | null {
	if (!url) return null;
	try {
		return new URL(url.includes('://') ? url : `https://${url}`).hostname.toLowerCase();
	} catch {
		return null;
	}
}

function hostMatches(host: string | null, list: string[]): boolean {
	return !!host && list.some((h) => host === h || host.endsWith(`.${h}`));
}

async function demoReachable(url: string): Promise<'ok' | 'blocked' | 'down'> {
	try {
		const res = await fetch(url.includes('://') ? url : `https://${url}`, {
			redirect: 'follow',
			// some hosts dislike missing UA
			headers: { 'user-agent': 'Mozilla/5.0 (preview.hackclub.tools checker)' },
			signal: AbortSignal.timeout(6000)
		});
		if (res.status >= 200 && res.status < 400) return 'ok';
		if (res.status === 401 || res.status === 403) return 'blocked';
		return 'down';
	} catch {
		return 'down';
	}
}

/* ── the engine ───────────────────────────────────────────────────── */

export async function runChecks(input: CheckInput): Promise<CheckResult[]> {
	const { snapshot, parsed, type, demoUrl, ysws, hackatime } = input;
	const out: CheckResult[] = [];
	const paths = snapshot.files.map((f) => f.path);
	const has = (rx: RegExp) => paths.some((p) => rx.test(p));
	const find = (rx: RegExp) => paths.find((p) => rx.test(p));

	// ai passes, in parallel: llm maps the tree → manifest (hardware only —
	// the manifest is all-hardware fields); jev classifies the project type.
	input.onStage?.('ai');
	const [manifest, subtypeRaw] = await Promise.all([
		type === 'hardware' ? inferManifest(snapshot) : Promise.resolve(null),
		jevSubtype(buildSubtypeState(snapshot))
	]);
	let subtype = subtypeRaw;
	const llmTag = (fromLlm: boolean) => (fromLlm && manifest ? RS.mappedByLlm : undefined);

	if (subtype) {
		input.onLog?.(`jev subtype → ${subtype.subtype} @${subtype.confidence.toFixed(2)} (${subtype.model})`);
		const confident = subtype.confidence >= 0.5 && subtype.subtype !== 'other';
		const looksHardware = subtype.subtype.startsWith('hardware-');
		if (confident && type === 'hardware' !== looksHardware) {
			out.push(
				result('type_mismatch', 'repo', 'note', undefined, `jev thinks: ${SUBTYPE_LABELS[subtype.subtype]}`)
			);
		}
		if (!confident) subtype = null; // too unsure to drive subtype checks
	} else {
		input.onLog?.('jev subtype → skipped (no backend configured)');
	}
	if (type === 'hardware') {
		input.onLog?.(
			manifest
				? `llm manifest: bom=${manifest.bom ?? '—'} schematic=${manifest.schematics.length} firmware=${manifest.firmware.length} cad=${manifest.cadSource.length}`
				: 'llm manifest → skipped (no key), filename regexes only'
		);
	}

	input.onStage?.('repo');

	/* repo basics */
	out.push(result('repo_accessible', 'repo', 'pass'));

	if (snapshot.commitCount === null) {
		out.push({ ...result('multiple_commits', 'repo', 'note'), detail: 'host didn’t expose a commit count' });
	} else if (snapshot.commitCount > 1) {
		out.push(result('multiple_commits', 'repo', 'pass'));
	} else {
		// a single squashed commit is a guideline red flag, but can't really be fixed retroactively → note only
		out.push(result('multiple_commits', 'repo', 'note'));
	}

	const rootFiles = paths.filter(
		(p) => !p.includes('/') && !/^\./.test(p) && !RX.license.test(p) && !/^readme(\.\w+)?$/i.test(p)
	);
	if (rootFiles.length <= 12) out.push(result('root_not_cluttered', 'repo', 'pass'));
	else out.push(result('root_not_cluttered', 'repo', 'warn', { rootFiles: rootFiles.length }));

	const junk = paths.filter((p) => RX.junk.test(p)).slice(0, 5);
	if (junk.length === 0) out.push(result('no_junk_files', 'repo', 'pass'));
	else
		out.push({
			...result('no_junk_files', 'repo', 'note'),
			detail: `harmless, but worth cleaning up: ${junk.join(', ')}`
		});

	const secrets = paths.filter((p) => RX.secret.test(p)).slice(0, 5);
	if (secrets.length === 0) out.push(result('no_secrets', 'repo', 'pass'));
	else out.push(result('no_secrets', 'repo', 'fail', { files: secrets.join(', ') }));

	if (has(RX.gitignore)) out.push(result('gitignore_present', 'repo', 'pass'));
	else out.push(result('gitignore_present', 'repo', 'note'));

	/* readme */
	input.onStage?.('readme');
	const readme = snapshot.readme;
	if (!readme) {
		input.onLog?.('no README found in the repo root');
		out.push(result('readme_present', 'readme', 'fail'));
	} else {
		out.push(result('readme_present', 'readme', 'pass'));

		// readme judging: llm (deepseek) first, jev nouls as fallback, heuristic last
		const judge = await judgeReadme(snapshot, type);
		const missingOf = (k: 'description' | 'setup' | 'other') => judge?.missing[k] ?? [];
		const missingAll = judge
			? [...judge.missing.description, ...judge.missing.setup, ...judge.missing.other]
			: [];
		input.onLog?.(
			judge
				? `readme ${judge.engine}: describes=${judge.describesProject.toFixed(2)} setup=${judge.hasSetupSteps.toFixed(2)} detailed=${judge.hasRequiredDetails.toFixed(2)} (${judge.model})${missingAll.length ? ` · missing: ${missingAll.join(', ')}` : ''}`
				: 'readme → no ai backend, heuristics only'
		);
		const judged =
			judge?.engine === 'llm' ? RS.judgedByLlm : judge ? RS.judgedByJev : RS.judgedByHeuristics;

		const prose = readme.text
			.replace(/```[\s\S]*?```/g, ' ')
			.replace(/^#+\s.*$/gm, ' ')
			.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
			.replace(/\[[^\]]*\]\([^)]*\)/g, ' ')
			.replace(/[*_`>-]/g, ' ')
			.trim();
		const heuristicDescribes = prose.length >= 120;
		const setupRx =
			/\b(install|setup|getting started|quick\s?start|how to (run|build|play|use|flash)|usage|npm i|npm install|pnpm|yarn |pip install|cargo (run|build)|make |platformio|wiring up|assembly|putting it together)\b/i;
		const heuristicSetup = setupRx.test(readme.text);
		const heuristicDetailed = heuristicDescribes && (type === 'hardware' ? true : heuristicSetup);

		// the headline row: "does this README have the required details?"
		const detailed = judge ? judge.hasRequiredDetails >= 0.65 : heuristicDetailed;
		out.push(result('readme_detailed', 'readme', detailed ? 'pass' : 'fail', undefined, judged));
		if (missingAll.length) {
			const row = out[out.length - 1];
			row.detail = `${judged} · missing: ${missingAll.join(', ')}`;
			// llm knows the exact gaps — replace the generic fix with them
			row.fix = `add to the README: ${missingAll.join(', ')}`;
		}

		// …then the specifics, so a fail tells you which part is missing
		const describes = judge ? judge.describesProject >= 0.65 : heuristicDescribes;
		if (describes) out.push(result('readme_has_description', 'readme', 'pass', undefined, judged));
		else {
			const r = result('readme_has_description', 'readme', 'fail', undefined, judged);
			if (missingOf('description').length) {
				r.detail = `${judged} · missing: ${missingOf('description').join(', ')}`;
				r.fix = `add to the README: ${missingOf('description').join(', ')}`;
			}
			out.push(r);
		}

		// hardware readmes document the build elsewhere (wiring diagrams / photos), no run steps needed
		if (type === 'software') {
			const hasSetup = judge ? judge.hasSetupSteps >= 0.65 : heuristicSetup;
			if (hasSetup) out.push(result('readme_has_setup', 'readme', 'pass', undefined, judged));
			else {
				const r = result('readme_has_setup', 'readme', 'fail', undefined, judged);
				if (missingOf('setup').length) {
					r.detail = `${judged} · missing: ${missingOf('setup').join(', ')}`;
					r.fix = `add to the README: ${missingOf('setup').join(', ')}`;
				}
				out.push(r);
			}
		}

		if (
			RX.readmeImageMd.test(readme.text) ||
			RX.readmeImageHtml.test(readme.text) ||
			snapshot.files.some((f) => /\.(png|jpe?g|webp|gif)$/i.test(f.path))
		)
			out.push(result('readme_has_media', 'readme', 'pass'));
		else out.push(result('readme_has_media', 'readme', 'warn'));
	}

	/* demo / playable link */
	input.onStage?.('demo');
	if (!demoUrl) {
		out.push(result('demo_provided', 'demo', 'warn'));
	} else {
		out.push(result('demo_provided', 'demo', 'pass'));

		if (isRepoUrl(demoUrl, parsed)) out.push(result('demo_is_not_repo', 'demo', 'fail'));
		else out.push(result('demo_is_not_repo', 'demo', 'pass'));

		const host = hostOf(demoUrl);
		const isVideo = hostMatches(host, VIDEO_HOSTS) || /\.(mp4|mov|webm|gif)(\?|#|$)/i.test(demoUrl);
		if (hostMatches(host, BAD_VIDEO_HOSTS)) {
			out.push(result('demo_host_allowed', 'demo', 'warn'));
		} else if (hostMatches(host, SLOW_HOSTS)) {
			out.push(result('demo_host_allowed', 'demo', 'warn'));
		} else if (isVideo && type === 'software') {
			out.push({
				...result('demo_host_allowed', 'demo', 'fail'),
				detail: 'video demos aren’t accepted as the playable link for software projects'
			});
		} else {
			out.push(result('demo_host_allowed', 'demo', 'pass'));
		}

		const reach = await demoReachable(demoUrl);
		input.onLog?.(`demo: ${demoUrl} → ${reach}`);
		if (reach === 'ok') out.push(result('demo_reachable', 'demo', 'pass'));
		else if (reach === 'blocked')
			out.push({
				...result('demo_reachable', 'demo', 'warn'),
				detail: 'request was blocked — fine if there’s bot protection, bad if there’s a login wall'
			});
		else out.push(result('demo_reachable', 'demo', 'warn'));
	}

	/* hardware-only checks — regex discovery, widened by the llm manifest */
	input.onStage?.('build');
	if (type === 'hardware') {
		const bom = find(RX.bom) ?? manifest?.bom ?? null;
		if (bom) {
			out.push(result('hw_bom', 'hardware', 'pass', undefined, llmTag(!find(RX.bom))));
		} else {
			out.push(result('hw_bom', 'hardware', 'fail'));
		}

		const rxPcb = has(RX.pcbSource) || has(RX.schematicSource);
		const llmPcb = (manifest?.schematics.length ?? 0) > 0;
		const hasPcb = rxPcb || llmPcb;
		const hasGerbersOnly = !hasPcb && has(RX.gerber);
		if (hasPcb) out.push(result('hw_schematic', 'hardware', 'pass', undefined, llmTag(!rxPcb)));
		else if (hasGerbersOnly)
			out.push({
				...result('hw_schematic', 'hardware', 'warn'),
				detail: 'found gerber exports but no editable pcb project files'
			});

		const rxWiring = find(RX.wiring);
		const wiring = rxWiring ?? manifest?.wiring ?? null;
		if (!hasPcb) {
			if (wiring) out.push(result('hw_wiring_diagram', 'hardware', 'pass', undefined, llmTag(!rxWiring)));
			else out.push(result('hw_wiring_diagram', 'hardware', 'warn'));
		}

		const meshRx = paths.filter((p) => RX.mesh3d.test(p));
		const cadRx = paths.filter((p) => RX.cadSource.test(p));
		const hasMesh = meshRx.length > 0 || (manifest?.cadMesh.length ?? 0) > 0;
		const hasCad = cadRx.length > 0 || (manifest?.cadSource.length ?? 0) > 0;
		if (hasMesh && !hasCad) {
			const stlOnly = [...new Set([...meshRx, ...(manifest?.cadMesh ?? [])])].slice(0, 3).join(', ');
			out.push(result('hw_cad_modifiable', 'hardware', 'warn', { stlOnly }));
		} else if (hasCad) {
			out.push(result('hw_cad_modifiable', 'hardware', 'pass', undefined, llmTag(cadRx.length === 0)));
		}
		// no 3D files at all → skip the CAD check entirely (project may be fully mechanical/PCB)

		const rxFirmware = has(RX.firmware);
		const llmFirmware = (manifest?.firmware.length ?? 0) > 0;
		const electronics = hasPcb || !!wiring || has(RX.gerber);
		if (rxFirmware || llmFirmware) out.push(result('hw_firmware', 'hardware', 'pass', undefined, llmTag(!rxFirmware)));
		else if (electronics) out.push(result('hw_firmware', 'hardware', 'note'));

		if (ysws?.requiresJournal) {
			const rxJournal = find(RX.journal);
			const journal = rxJournal ?? manifest?.journal ?? null;
			if (journal) out.push(result('hw_journal', 'ysws', 'pass', undefined, llmTag(!rxJournal)));
			else out.push(result('hw_journal', 'ysws', 'fail'));
		}
	}

	/* software subtype requirements (package hosts, stores, releases, invite links) */
	if (type === 'software' && subtype && snapshot.readme) {
		const readmeText = snapshot.readme.text;
		const PACKAGE_HOST = /npmjs\.com\/package\/|pypi\.org\/project\/|crates\.io\/crates\/|rubygems\.org\/gems\/|pkg\.go\.dev\/|packagist\.org\/packages\/|hub\.docker\.com\/r\/|nuget\.org\/packages\/|brew\.sh|apps\.apple\.com|play\.google\.com/i;
		const EXT_STORE = /chrome\.google\.com\/webstore|addons\.mozilla\.org|microsoftedge\.microsoft\.com\/addons/i;
		const BOT_LINK = /discord\.com\/(api\/)?oauth2\/authorize|discord\.gg\/|discord\.com\/invite|slack\.com\/oauth|t\.me\//i;
		const MOBILE_STORE = /play\.google\.com|apps\.apple\.com|testflight\.apple\.com|\.apk\b/i;
		const ITCH = /itch\.io/i;

		switch (subtype.subtype) {
			case 'desktop-app': {
				if (PACKAGE_HOST.test(readmeText)) {
					out.push(result('sub_desktop_release', 'software', 'pass'));
				} else {
					const rel = await findReleaseBinaries(parsed);
					if (rel === true) out.push(result('sub_desktop_release', 'software', 'pass'));
					else if (rel === null)
						out.push({
							...result('sub_desktop_release', 'software', 'note'),
							detail: 'not a github repo — can’t check releases; make sure a build link exists'
						});
					else out.push(result('sub_desktop_release', 'software', 'warn'));
				}
				break;
			}
			case 'game': {
				if (ITCH.test(readmeText)) out.push(result('sub_game_release', 'software', 'pass'));
				else {
					const rel = await findReleaseBinaries(parsed);
					if (rel === true) out.push(result('sub_game_release', 'software', 'pass'));
					else if (rel === null)
						out.push({
							...result('sub_game_release', 'software', 'note'),
							detail: 'not a github repo — can’t check releases; make sure a playable build exists'
						});
					else out.push(result('sub_game_release', 'software', 'warn'));
				}
				break;
			}
			case 'cli-tool': {
				if (PACKAGE_HOST.test(readmeText)) out.push(result('sub_cli_pkg', 'software', 'pass'));
				else {
					const rel = await findReleaseBinaries(parsed);
					if (rel === true) out.push(result('sub_cli_pkg', 'software', 'pass'));
					else out.push(result('sub_cli_pkg', 'software', 'warn'));
				}
				break;
			}
			case 'library':
				out.push(result('sub_library_pkg', 'software', PACKAGE_HOST.test(readmeText) ? 'pass' : 'warn'));
				break;
			case 'browser-extension':
				out.push(result('sub_extension_store', 'software', EXT_STORE.test(readmeText) ? 'pass' : 'warn'));
				break;
			case 'chat-bot':
				out.push(result('sub_bot_link', 'software', BOT_LINK.test(readmeText) ? 'pass' : 'warn'));
				break;
			case 'mobile-app':
				out.push(result('sub_mobile_dist', 'software', MOBILE_STORE.test(readmeText) ? 'pass' : 'warn'));
				break;
		}
	}

	/* hackatime */
	input.onStage?.('hackatime');
	if (!hackatime || !hackatime.connected) {
		out.push({ ...result('hk_hours_logged', 'hackatime', 'note'), detail: 'connect hackatime on the home page to check hours' });
	} else if (hackatime.selected.length === 0) {
		input.onLog?.('hackatime: connected, no projects selected');
		out.push(result('hk_projects_selected', 'hackatime', 'note'));
	} else {
		out.push(result('hk_projects_selected', 'hackatime', 'pass'));
		const total = hackatime.selected.reduce((sum, p) => sum + p.totalSeconds, 0);
		input.onLog?.(`hackatime: ${hoursText(total)} across ${hackatime.selected.length} project(s)`);
		const minHours = ysws?.minHours ?? 1;
		const needed = `${minHours}h`;
		if (total >= minHours * 3600) {
			out.push({
				...result('hk_hours_logged', 'hackatime', 'pass'),
				detail: `${hoursText(total)} logged across ${hackatime.selected.length} project(s)`
			});
		} else if (total > 0) {
			out.push(
				result('hk_hours_logged', 'hackatime', 'warn', { logged: hoursText(total), needed })
			);
		} else {
			out.push(result('hk_hours_logged', 'hackatime', 'fail', { logged: '0h', needed }));
		}
	}

	return out;
}

/* ── report assembly ──────────────────────────────────────────────── */

/** compact structural summary of the repo for jev's subtype question */
function buildSubtypeState(snapshot: RepoSnapshot): Record<string, unknown> {
	const paths = snapshot.files.map((f) => f.path);
	const topLevel = [...new Set(paths.map((p) => p.split('/')[0]))].slice(0, 40);
	const counts = new Map<string, number>();
	for (const p of paths) {
		const m = /\.([a-z0-9_]{1,12})$/i.exec(p);
		if (m) {
			const ext = m[1].toLowerCase();
			counts.set(ext, (counts.get(ext) ?? 0) + 1);
		}
	}
	const extensions = [...counts.entries()]
		.sort((a, b) => b[1] - a[1])
		.slice(0, 12)
		.map(([ext, n]) => `.${ext}×${n}`);
	const NOTABLE =
		/kicad|gerber|\.stl|\.step|\.stp|\.f3d|\.fzz|\.sch$|bom|parts|components|journal|manifest\.json|platformio|esphome|\.ino|package\.json|Cargo\.toml|requirements\.txt|pyproject\.toml|Gemfile|pom\.xml|build\.gradle|pubspec\.yaml|\.xcodeproj|wrangler\.toml|tauri\.conf|electron|smali|bin\//i;
	const notable = paths.filter((p) => NOTABLE.test(p)).slice(0, 30);
	// facts we already know — jev judges better with them than from raw shape alone
	const signals = {
		kicadProjectFiles: paths.filter((p) => /\.kicad_(pcb|sch|pro)$/i.test(p)).length,
		otherPcbSourceFiles: paths.filter((p) => /\.(brd|pcbdoc|epro|PrjPcb|fzz)$/i.test(p)).length,
		gerberExports: paths.filter((p) => /\.(gbr|gtl|gbl|gts|gbs)$/i.test(p)).length,
		stlMeshes: paths.filter((p) => /\.(stl|3mf)$/i.test(p)).length,
		stepOrF3d: paths.filter((p) => /\.(step|stp|f3d|fcstd)$/i.test(p)).length,
		firmwareLike: paths.filter((p) =>
			/\.(ino|uf2)$|platformio\.ini$|esphome[^/]*\.ya?ml$|(^|\/)(firmware|fw|src)\/[^/]*\.(c|cpp|h|hpp)$|main\.(py|c|cpp)$/i.test(p)
		).length,
		webDeployConfig: paths.filter((p) => /^(vercel\.json|netlify\.toml|wrangler\.toml|Dockerfile|fly\.toml)$/i.test(p)).length,
		browserExtManifest: paths.filter((p) => /manifest\.json$/i.test(p)).length,
		cliBinFiles: paths.filter((p) => /^bin\//.test(p)).length,
		packageManifests: paths.filter((p) =>
			/^package\.json$|Cargo\.toml$|requirements\.txt$|pyproject\.toml$|pubspec\.yaml$|build\.gradle(kts)?$/i.test(p)
		).length
	};
	return { repo: snapshot.label, totalFiles: paths.length, topLevel, extensions, notable, signals };
}

/** github-only (cheap): does any recent release carry installable binaries? */
async function findReleaseBinaries(parsed: ParsedRepoUrl): Promise<boolean | null> {
	if (parsed.host !== 'github.com' && parsed.host !== 'www.github.com') return null;
	try {
		const headers: Record<string, string> = {
			'user-agent': 'preview.hackclub.tools (sveltekit)',
			accept: 'application/json'
		};
		if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;
		const res = await fetch(
			`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/releases?per_page=5`,
			{ headers, signal: AbortSignal.timeout(8000) }
		);
		if (!res.ok) return null;
		const releases = await res.json();
		if (!Array.isArray(releases) || releases.length === 0) return false;
		return releases.some(
			(r: any) =>
				Array.isArray(r?.assets) &&
				r.assets.some((a: any) => /\.(exe|msi|dmg|pkg|appimage|deb|rpm|zip|apk|ipa|jar)$/i.test(String(a?.name ?? '')))
		);
	} catch {
		return null;
	}
}

export function buildReport(
	input: CheckInput,
	checksList: CheckResult[]
): Report {
	const { snapshot, type, ysws, hackatime, demoUrl } = input;

	const fails = checksList.filter((c) => c.severity === 'fail').length;
	const warns = checksList.filter((c) => c.severity === 'warn').length;
	const scorable = checksList.filter((c) => c.severity !== 'note');
	const passed = scorable.filter((c) => c.severity === 'pass').length;

	const h1 = snapshot.readme?.text.match(/^#\s+(.+)$/m)?.[1]?.trim();

	let hoursLogged: string | null = null;
	if (hackatime?.connected && hackatime.selected.length > 0) {
		const total = hackatime.selected.reduce((s, p) => s + p.totalSeconds, 0);
		hoursLogged = hoursText(total);
	}

	return {
		meta: {
			repoLabel: snapshot.label,
			type,
			ysws,
			hackatimeProjects: hackatime?.selected.map((p) => p.name) ?? [],
			demoUrl
		},
		status: fails > 0 ? 'needs-work' : warns > 0 ? 'almost' : 'ready',
		stats: {
			commits: snapshot.commitCount,
			commitsDisplay:
				snapshot.commitCount === null
					? '…'
					: snapshot.commitCountIsFloor
						? `${snapshot.commitCount}+`
						: `${snapshot.commitCount}`,
			files: snapshot.files.length,
			hoursLogged,
			checksPassed: `${passed}/${scorable.length}`
		},
		projectName: h1 ?? snapshot.repo,
		screenshotDataUrl: snapshot.screenshotDataUrl,
		checks: checksList
	};
}
