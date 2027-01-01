/**
 * the pre-review engine: turns a repo snapshot + user inputs into the
 * friendly checklist a first-pass reviewer would otherwise write by hand.
 */
import { checks as S, checkNotes as N, report as RS, hoursText } from '$lib/strings';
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
import { jevSubtype, SUBTYPE_LABELS, type SubtypeId } from '../ai/jev';
import { judgeReadme } from '../ai/readmeJudge';
import { readmeHasRealImage } from '../readmeImage';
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
	/* always a secret, whatever the content: a private key or a credentials blob */
	secretFile: /(^|\/)(.*\.pem|id_rsa|credentials\.json)$/i,
	/* env-style files: only a leak if the values inside look real (see looksLikeTemplate) */
	secretEnv: /(^|\/)(\.env(?!\.(example|sample|template|dist)\b)[^\/]*$|\.env$|secrets\.(json|ya?ml|toml)$)/i,
	bom: /(^|\/)bom[\w\- ]*\.(csv|tsv|md|xlsx|ods)$/i,
	pcbSource: /\.(kicad_pro|kicad_pcb|kicad_sch|sch|brd|epro|PrjPcb)$/i,
	schematicSource: /\.(kicad_sch|sch)$/i,
	/* a schematic exported for viewing: schematic.pdf, board.sch.png, … */
	schematicExport: /schemat?ic[^\/]*\.(pdf|png|svg|jpe?g|webp)$|\.sch\.(pdf|png|svg|jpe?g)$/i,
	gerber: /\.(gbr|gtl|gbl|gts|gbs|gto|gbo|gtp|gbp|gm1|gko|drl)$/i,
	mesh3d: /\.(stl|3mf|obj|dxf)$/i,
	cadSource: /\.(step|stp|f3d|fcstd|scad|ipt)$/i,
	wiring: /wir(ing|e)[^\/]*\.(png|jpe?g|webp|svg|pdf|md)|diagram[^\/]*\.(png|jpe?g|webp|svg|pdf)|\.fzz$/i,
	firmware: /\.(ino|uf2)$|(^|\/)(firmware|fw|src)\/[^\/]*\.(c|cpp|h|hpp|py)$|platformio\.ini$|esphome[^\/]*\.ya?ml$/i,
	journal: /^(journal|devlog|log)\.(md|txt)$/i,
	readmeImageMd: /!\[[^\]]*\]\((?!https?:\/\/[^)]*badge)[^)]+\)/i,
	readmeImageHtml: /<img\b[^>]*\bsrc\s*=\s*["'](?!https?:\/\/[^"']*(?:badge|shields\.io))[^"']+["']/i,
	/* platform markers (used once jev says "mobile app" / "desktop app") */
	ios: /\.xcodeproj\/|\.xcworkspace\/|\.swift$|\.xcconfig$|(^|\/)(Podfile|Package\.swift)$|Info\.plist$/i,
	android: /AndroidManifest\.xml$|(^|\/)build\.gradle(\.kts)?$/,
	/* python */
	pyManifest: /(^|\/)(requirements(-[\w.]+)?\.txt|pyproject\.toml|setup\.py|Pipfile|setup\.cfg)$/,
	pyPackager: /pyinstaller|py2app|nuitka|cx_?freeze|briefcase/i,
	pyWebDeploy:
		/(^|\/)(vercel\.json|netlify\.toml|Procfile|runtime\.txt|fly\.toml|render\.yaml|nixpacks\.toml)$|(^|\/)(manage|wsgi|asgi)\.py$/,
	/* a video link, wherever we need "is there a demo recording?" */
	videoLink: /youtube\.com|youtu\.be|vimeo\.com|loom\.com|streamable\.com|\.(mp4|mov|webm)(\?|#|\)|\s|$)/i
};

// app-server frameworks only: generic http libs (aiohttp, starlette…) are just as
// common in clis, and a dockerfile alone doesn't make something a web app
const PY_WEB_FRAMEWORK =
	/\b(flask|fastapi|django|streamlit|uvicorn|gunicorn|nicegui|gradio|reflex|solara|litestar|dash)\b/i;

/* ── secret content classification ────────────────────────────────── */

/** values that stand in for a real one: <your_key>, xxx, change-me, … */
const PLACEHOLDER_VALUE =
	/^(<[^>]*>|\[[^\]]*\]|\{[^}]*\}|\(.*\)|x{3,}|\*{3,}|\.{3,}|-+|~+|…|your[ _-].*|my[ _-].*|change[ _-]?me|replace[ _-]?(me|this|with).*|.*(replace|your[_ -]?(key|token|secret)|dummy).*|todo.*|tbd|fixme.*|example.*|sample.*|placeholder.*|dummy.*|fake.*|insert[ _-].*|fill[ _-].*|.*[_-]here|here|none|null|nil)$/i;
/** defaults nobody minds seeing: flags, numbers, local/dev addresses */
const DEFAULT_VALUE = /^(true|false|\d+|.*\b(localhost|127\.0\.0\.1|example\.(com|org|net|dev))\b.*)$/i;
/** only keys with a name like this hold a secret — APP_NAME=preview is a value, not a leak */
const SECRET_KEY = /KEY|SECRET|TOKEN|PASSW?O?RD?|PWD|API|AUTH|CREDENTIAL|PRIVATE|CERT|DSN|SALT/i;
/** a connection string only matters when it carries a password */
const CREDS_IN_URL = /^[a-z][\w+.-]*:\/\/[^\s/@:]+:[^\s/@]+@/i;
/** well-known token shapes — a leak whatever the key is called */
const TOKEN_VALUE =
	/\b(sk-[A-Za-z0-9_-]{16,}|sk-(live|test)_[A-Za-z0-9]{8,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[abpr]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_\-]{20,}|hooks\.slack\.com\/services\/|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.)/;
/** long, mixed letters/digits/symbols, no spaces: generated rather than typed */
const HIGH_ENTROPY = /^(?=[^\s]{24,}$)(?=[^\s]*[A-Za-z])(?=[^\s]*\d)(?=[^\s]*[^A-Za-z0-9])/;
/** a value under a PUBLIC_* style name (or a version / path / name) isn't a secret */
const PUBLIC_KEY = /(^|_)PUBLIC(_|$)|VERSION|_ENV(IRONMENT)?$|_NAME$|_TITLE$|_PATH$|_DIR(ECTORY)?$/i;
/** a KEY=VALUE / KEY: VALUE line, as found in .env, secrets.json-ish and secrets.yaml files */
const ASSIGNMENT = /^\s*(?:export\s+)?["']?([A-Za-z_][\w.\-]*)["']?\s*[=:]\s*(.*)$/;

/**
 * true when an env-style file holds no real values — only blanks, placeholders
 * and harmless defaults. a file we can't find a single assignment in isn't
 * trusted (it may be a format we don't parse), so that returns false.
 */
export function looksLikeTemplate(text: string): boolean {
	let assignments = 0;
	for (const rawLine of text.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line || line.startsWith('#') || line.startsWith('//')) continue;
		const m = ASSIGNMENT.exec(line);
		if (!m) continue;
		const key = m[1];
		const value = m[2].trim().replace(/^["']|["',;\s]+$/g, '').trim();
		if (!value || /^\$\{.*\}$/.test(value)) continue; // blank or references another var
		assignments++;
		if (PLACEHOLDER_VALUE.test(value) || DEFAULT_VALUE.test(value)) continue;
		// a known token shape is a leak whatever it's called; otherwise the key has
		// to look secret-like and the value real (generated, or a url with a password)
		const urlKey = /_URL$|_URI$|DATABASE|DSN/.test(key);
		const looksReal = HIGH_ENTROPY.test(value) || !urlKey;
		if (
			TOKEN_VALUE.test(value) ||
			(urlKey && CREDS_IN_URL.test(value)) ||
			(SECRET_KEY.test(key) && !PUBLIC_KEY.test(key) && !urlKey && looksReal)
		)
			return false;
	}
	return assignments > 0;
}

/* ── demo url classification ──────────────────────────────────────── */

const SLOW_HOSTS = ['streamlit.app', 'onrender.com', 'render.com'];
const VIDEO_HOSTS = ['youtube.com', 'youtu.be', 'vimeo.com', 'loom.com'];
const BAD_VIDEO_HOSTS = ['drive.google.com', 'docs.google.com'];
/** tunnels into the author's own machine — gone as soon as their laptop sleeps */
const TUNNEL_HOSTS = [
	'ngrok.io',
	'ngrok-free.app',
	'ngrok.dev',
	'bore.pub',
	'trycloudflare.com',
	'cfargotunnel.com',
	'localtunnel.me',
	'loca.lt',
	'serveo.net',
	'pagekite.me',
	'pinggy.io',
	'zrok.io'
];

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

/** localhost / loopback / LAN addresses — only reachable from the author's own network */
function isLocalHost(host: string | null): boolean {
	if (!host) return false;
	if (host === 'localhost' || host.endsWith('.localhost')) return true;
	if (host === '[::1]' || host === '0.0.0.0' || /\.local$|\.internal$|\.arpa$/.test(host)) return true;
	return /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
}

type DemoHostWhy = 'local' | 'tunnel' | 'vercel' | 'drive' | 'slow' | 'video';

function classifyDemoHost(
	url: string,
	type: ProjectType,
	subtype: SubtypeId | null
): { severity: CheckSeverity; why?: DemoHostWhy } {
	const host = hostOf(url);
	const isVideo =
		hostMatches(host, VIDEO_HOSTS) || /\.(mp4|mov|webm|gif)(\?|#|$)/i.test(url);
	if (isLocalHost(host)) return { severity: 'fail', why: 'local' };
	if (hostMatches(host, TUNNEL_HOSTS)) return { severity: 'fail', why: 'tunnel' };
	// vercel.com/<you>/<project> is the dashboard; the site lives on *.vercel.app
	if (host === 'vercel.com' || host?.endsWith('.vercel.com')) return { severity: 'fail', why: 'vercel' };
	if (hostMatches(host, BAD_VIDEO_HOSTS)) return { severity: 'warn', why: 'drive' };
	if (hostMatches(host, SLOW_HOSTS)) return { severity: 'warn', why: 'slow' };
	// ios builds can't be installed by reviewers, so a video *is* the demo there
	if (isVideo && type === 'software' && subtype !== 'mobile-app') return { severity: 'fail', why: 'video' };
	return { severity: 'pass' };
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

	const junk = paths.filter((p) => RX.junk.test(p)).slice(0, 5);
	if (junk.length === 0) out.push(result('no_junk_files', 'repo', 'pass'));
	else
		out.push({
			...result('no_junk_files', 'repo', 'note'),
			detail: `harmless, but worth cleaning up: ${junk.join(', ')}`
		});

	// key files and credentials blobs are a leak on sight; env-style files only
	// count as one when the values inside look real (a committed .env.production
	// with defaults and no keys is a template, not a leak)
	const secretFiles = snapshot.files.filter((f) => RX.secretFile.test(f.path));
	const envFiles = snapshot.files.filter((f) => RX.secretEnv.test(f.path));
	const leakedEnv = envFiles.filter((f) => !f.text || !looksLikeTemplate(f.text));
	const templateOnly = envFiles.length > 0 && leakedEnv.length === 0 && secretFiles.length === 0;
	if (secretFiles.length === 0 && leakedEnv.length === 0) {
		if (templateOnly) {
			input.onLog?.(`secrets: ${envFiles.map((f) => f.path).join(', ')} → only default/placeholder values`);
			out.push({
				...result('no_secrets', 'repo', 'note', { files: envFiles.map((f) => f.path).join(', ') }, N.secrets_only_defaults.d)
			});
		} else out.push(result('no_secrets', 'repo', 'pass'));
	} else {
		const names = [...secretFiles, ...leakedEnv].map((f) => f.path);
		const unread = leakedEnv.filter((f) => !f.text).map((f) => f.path);
		out.push(
			result('no_secrets', 'repo', 'fail', { files: names.join(', ') }, unread.length ? N.secrets_unread.d : undefined)
		);
	}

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
		// every gap the llm named, each listed once
		const missingAll = judge
			? [...new Set([...judge.missing.description, ...judge.missing.setup, ...judge.missing.other])]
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
		const readmeHasImage =
			RX.readmeImageMd.test(readme.text) ||
			RX.readmeImageHtml.test(readme.text) ||
			snapshot.files.some((f) => /\.(png|jpe?g|webp|gif)$/i.test(f.path));
		// without an ai backend: a description, run steps (hardware documents the build
		// elsewhere) and at least one image stand in for "all the required details"
		const heuristicDetailed =
			heuristicDescribes && (type === 'hardware' || heuristicSetup) && readmeHasImage;

		// the one readme-quality row: "does this README have the required details?"
		const detailed = judge ? judge.hasRequiredDetails >= 0.65 : heuristicDetailed;
		const detailedRow = result('readme_detailed', 'readme', detailed ? 'pass' : 'fail', undefined, judged);
		// the llm knows the exact gaps — list each one once, as a bullet, instead of the generic fix
		if (!detailed && missingAll.length) {
			detailedRow.fix = RS.readmeMissingIntro;
			detailedRow.fixItems = missingAll;
		}
		out.push(detailedRow);

		// its own row because reviewers bounce on image-less READMEs specifically:
		// an *embedded* project image — badges, shields, logos and workflow
		// status svgs deliberately don't count (shared with the report-card picker
		// in readmeImage.ts)
		out.push(
			result('readme_has_image', 'readme', readmeHasRealImage(readme.text) ? 'pass' : 'fail')
		);
	}

	/* demo / playable link */
	input.onStage?.('demo');
	if (!demoUrl) {
		out.push(result('demo_provided', 'demo', 'warn', { type, subtype: subtype?.subtype ?? null }));
	} else {
		out.push(result('demo_provided', 'demo', 'pass', { type, subtype: subtype?.subtype ?? null }));

		if (isRepoUrl(demoUrl, parsed)) out.push(result('demo_is_not_repo', 'demo', 'fail'));
		else out.push(result('demo_is_not_repo', 'demo', 'pass'));

		const verdict = classifyDemoHost(demoUrl, type, subtype?.subtype ?? null);
		const hostRow = result('demo_host_allowed', 'demo', verdict.severity);
		const why = verdict.why ? (S.demo_host_allowed as unknown as { why: Record<string, { d: string; fix: string }> }).why[verdict.why] : null;
		if (why) {
			hostRow.detail = why.d;
			if (hostRow.fix) hostRow.fix = why.fix;
		}
		input.onLog?.(`demo host: ${hostOf(demoUrl)} → ${verdict.why ?? 'ok'}`);
		out.push(hostRow);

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
		// file layout is a hardware concern: firmware/, cad/, docs/ next to each other.
		// software repos legitimately carry many root-level config files (package.json,
		// vite.config.ts, tsconfig.json, …), so they aren't judged on this.
		const rootFiles = paths.filter(
			(p) => !p.includes('/') && !/^\./.test(p) && !RX.license.test(p) && !/^readme(\.\w+)?$/i.test(p)
		);
		if (rootFiles.length <= 12) out.push(result('root_not_cluttered', 'hardware', 'pass'));
		else out.push(result('root_not_cluttered', 'hardware', 'warn', { rootFiles: rootFiles.length }));

		const bom = find(RX.bom) ?? manifest?.bom ?? null;
		if (bom) {
			out.push(result('hw_bom', 'hardware', 'pass', undefined, llmTag(!find(RX.bom))));
		} else {
			out.push(result('hw_bom', 'hardware', 'fail'));
		}

		const rxFirmware = has(RX.firmware);
		const llmFirmware = (manifest?.firmware.length ?? 0) > 0;
		// jev's subtype decides what the build *should* contain: a hand-wired
		// circuit has no pcb layout by design, a print may have no electronics at all
		const handwired = subtype?.subtype === 'hardware-handwired';
		const printed = subtype?.subtype === 'hardware-3d-print';
		if (handwired) input.onLog?.('hardware: hand-wired build → pcb / schematic files not required');
		const anyElectronics =
			has(RX.pcbSource) || has(RX.schematicSource) || has(RX.gerber) || rxFirmware || llmFirmware;

		const rxPcb = has(RX.pcbSource) || has(RX.schematicSource);
		const llmPcb = (manifest?.schematics.length ?? 0) > 0;
		const hasPcb = rxPcb || llmPcb;
		const hasGerbersOnly = !hasPcb && has(RX.gerber);
		// pcb sources are only a requirement for projects that aren't hand-wired / printed
		const pcbRequired = hasPcb || (!handwired && !printed);
		if (hasPcb) out.push(result('hw_schematic', 'hardware', 'pass', undefined, llmTag(!rxPcb)));
		else if (hasGerbersOnly)
			out.push({
				...result('hw_schematic', 'hardware', 'warn'),
				detail: 'found gerber exports but no editable pcb project files'
			});
		else if (pcbRequired) out.push(result('hw_schematic', 'hardware', 'fail'));
		// else: no pcb to commit — the wiring diagram row covers how it's built

		// a designed pcb should also ship the fabrication files, not only the sources
		if (hasPcb) {
			if (has(RX.gerber)) out.push(result('hw_gerbers', 'hardware', 'pass'));
			else out.push(result('hw_gerbers', 'hardware', 'warn'));

			// optional nicety, not a requirement: an exported pdf/image or a kicanvas link
			// lets reviewers read the schematic without a cad tool
			const kicanvas = /kicanvas\.org/i.test(snapshot.readme?.text ?? '');
			if (kicanvas || has(RX.schematicExport)) {
				out.push(
					kicanvas && !has(RX.schematicExport)
						? { ...result('hw_schematic_viewable', 'hardware', 'pass'), detail: S.hw_schematic_viewable.kicanvas }
						: result('hw_schematic_viewable', 'hardware', 'pass')
				);
			} else out.push(result('hw_schematic_viewable', 'hardware', 'note'));
		}

		const rxWiring = find(RX.wiring);
		const wiring = rxWiring ?? manifest?.wiring ?? null;
		if (!hasPcb) {
			if (wiring) out.push(result('hw_wiring_diagram', 'hardware', 'pass', undefined, llmTag(!rxWiring)));
			// for a hand-wired build the diagram stands in for the schematic, so it's a must
			else if (handwired)
				out.push({ ...result('hw_wiring_diagram', 'hardware', 'fail'), ...withNote(N.hw_wiring_handwired) });
			// a pure print (no electronics at all) has nothing to wire
			else if (printed && !anyElectronics)
				input.onLog?.('hardware: 3d print without electronics → wiring diagram not required');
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

		const electronics = anyElectronics || !!wiring || handwired;
		if (rxFirmware || llmFirmware) out.push(result('hw_firmware', 'hardware', 'pass', undefined, llmTag(!rxFirmware)));
		else if (electronics) out.push(result('hw_firmware', 'hardware', 'note'));

		if (ysws?.requiresJournal) {
			const rxJournal = find(RX.journal);
			const journal = rxJournal ?? manifest?.journal ?? null;
			if (journal) {
				out.push(result('hw_journal', 'ysws', 'pass', undefined, llmTag(!rxJournal)));
				// lapse-tracked programs verify hours through the recordings linked in the journal
				if (ysws.usesLapse) {
					const text = snapshot.files.find((f) => f.path === journal)?.text ?? '';
					if (/lapse\.hackclub\.com/i.test(text)) out.push(result('hw_journal_recordings', 'ysws', 'pass'));
					else out.push(result('hw_journal_recordings', 'ysws', 'warn'));
				}
			} else out.push(result('hw_journal', 'ysws', 'fail'));
		}
	}

	/* software subtype requirements (package hosts, stores, releases, invite links) */
	// one github releases lookup per run, shared by every check that needs it
	let releaseInfo: Promise<ReleaseInfo> | null = null;
	const releases = () => (releaseInfo ??= getReleases(parsed));

	if (type === 'software' && subtype && snapshot.readme) {
		const readmeText = snapshot.readme.text;
		const PACKAGE_HOST = /npmjs\.com\/package\/|pypi\.org\/project\/|crates\.io\/crates\/|rubygems\.org\/gems\/|pkg\.go\.dev\/|packagist\.org\/packages\/|hub\.docker\.com\/r\/|nuget\.org\/packages\/|brew\.sh|apps\.apple\.com|play\.google\.com/i;
		const EXT_STORE = /chrome\.google\.com\/webstore|addons\.mozilla\.org|microsoftedge\.microsoft\.com\/addons/i;
		const BOT_LINK = /discord\.com\/(api\/)?oauth2\/authorize|discord\.gg\/|discord\.com\/invite|slack\.com\/oauth|t\.me\//i;
		const MOBILE_STORE = /play\.google\.com|apps\.apple\.com|testflight\.apple\.com|\.apk\b/i;
		const ITCH = /itch\.io/i;

		switch (subtype.subtype) {
			case 'desktop-app': {
				const rel = await releases();
				if (PACKAGE_HOST.test(readmeText)) out.push(result('sub_desktop_release', 'software', 'pass'));
				else if (rel.state === 'binaries') out.push(result('sub_desktop_release', 'software', 'pass'));
				else if (rel.state === 'unknown')
					out.push({ ...result('sub_desktop_release', 'software', 'note'), detail: N.sub_release_unchecked.d });
				else out.push(result('sub_desktop_release', 'software', 'fail'));

				// windows blocks unsigned .exe files, macos blocks unsigned .app bundles — say how to get past it
				const notesOs = /(windows|macos|mac os|ubuntu|debian|linux|\.net (framework|runtime|[0-9])|visual c\+\+|webkit2?gtk)/i.test(readmeText);
				const notesFirstRun = /(unblock|smart ?screen|more info|run anyway|right[- ]?click|gatekeeper|unidentified developer|open anyway|chmod \+x|xattr)/i.test(readmeText);
				out.push(
					result('sub_desktop_run_notes', 'software', notesOs && notesFirstRun ? 'pass' : 'warn')
				);
				break;
			}
			case 'game': {
				// a web game's "build" is the hosted url itself — a public, non-tunnel
				// demo link (custom domain, *.vercel.app, hackclub.app…) is playable
				const hostedPlay =
					!!demoUrl &&
					!isRepoUrl(demoUrl, parsed) &&
					classifyDemoHost(demoUrl, type, subtype.subtype).severity === 'pass';
				if (hostedPlay) {
					const row = result('sub_game_release', 'software', 'pass');
					row.detail = N.sub_game_hosted.d;
					out.push(row);
				} else if (ITCH.test(readmeText)) out.push(result('sub_game_release', 'software', 'pass'));
				else {
					const rel = await releases();
					if (rel.state === 'binaries') out.push(result('sub_game_release', 'software', 'pass'));
					else if (rel.state === 'unknown')
						out.push({
							...result('sub_game_release', 'software', 'note'),
							detail: 'not a github repo — can’t check releases; make sure a playable build exists'
						});
					else out.push(result('sub_game_release', 'software', 'warn'));
				}
				break;
			}
			case 'cli-tool': {
				// a cli ships as a compiled binary on a release page; a package-host
				// listing alone is a start, but reviewers still want the binary
				const rel = await releases();
				const binary = rel.assets.some((n) => BINARY_ASSET.test(n) || !/\.[a-z0-9]{1,5}$/i.test(n));
				if (binary) out.push(result('sub_cli_pkg', 'software', 'pass'));
				else if (PACKAGE_HOST.test(readmeText))
					out.push({ ...result('sub_cli_pkg', 'software', 'warn'), ...withNote(N.sub_cli_pkg_only) });
				else if (rel.state === 'unknown')
					out.push({ ...result('sub_cli_pkg', 'software', 'note'), detail: N.sub_release_unchecked.d });
				else out.push(result('sub_cli_pkg', 'software', 'fail'));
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
			case 'mobile-app': {
				const ios = has(RX.ios);
				// without platform markers, keep the store/apk check rather than guessing
				const android = has(RX.android) || !ios;
				if (android) {
					const rel = await releases();
					if (MOBILE_STORE.test(readmeText) || rel.assets.some((n) => /\.(apk|aab)$/i.test(n)))
						out.push(result('sub_mobile_dist', 'software', 'pass'));
					else if (rel.state === 'unknown')
						out.push({ ...result('sub_mobile_dist', 'software', 'note'), detail: N.sub_release_unchecked.d });
					else if (rel.state === 'no-binaries')
						out.push({ ...result('sub_mobile_dist', 'software', 'fail'), ...withNote(N.sub_mobile_dist_none) });
					else out.push(result('sub_mobile_dist', 'software', 'fail'));
				}
				// reviewers can't install unsigned ios builds, so a video is the only way they see it
				if (ios)
					out.push(
						result('sub_ios_demo_video', 'software', RX.videoLink.test(readmeText) ? 'pass' : 'fail')
					);
				break;
			}
		}
	}

	/* python: reviewers won't install python or pip dependencies, so a standalone
	 * script, cli or desktop app must ship a compiled binary (pyinstaller, nuitka…).
	 * a python *web* app is "web playable" — it lives on a host and is exempt. */
	if (type === 'software' && snapshot.readme && isPythonProject(snapshot)) {
		// a library ships to pypi, a bot/extension/mobile app isn't a thing you compile & double-click
		const exemptSubtype =
			subtype !== null &&
			(['library', 'browser-extension', 'chat-bot', 'mobile-app'] as SubtypeId[]).includes(
				subtype.subtype
			);
		const exemptReason =
			subtype?.subtype === 'web-app'
				? 'jev: web app'
				: isPythonWeb(snapshot)
					? 'web framework / web deploy config'
					: exemptSubtype
						? `jev: ${SUBTYPE_LABELS[subtype!.subtype]}`
						: null;
		if (exemptReason) {
			input.onLog?.(`python project → compiled-binary check skipped (${exemptReason})`);
		} else {
			const packager = paths.find((p) => RX.pyPackager.test(p) || /\.spec$/i.test(p));
			const rel = await releases();
			input.onLog?.(
				`python project → release: ${rel.state}${rel.assets.length ? ` (${rel.assets.slice(0, 3).join(', ')})` : ''}${packager ? ` · packager config: ${packager}` : ''}`
			);
			if (rel.state === 'binaries')
				out.push({
					...result('sub_python_binary', 'software', 'pass'),
					detail: packager ? `${N.sub_python_binary_packager.d}: ${packager.split('/').pop()}` : undefined
				});
			else if (rel.state === 'no-binaries')
				out.push({ ...result('sub_python_binary', 'software', 'fail'), ...withNote(N.sub_python_binary_none) });
			else if (rel.state === 'unknown')
				out.push({ ...result('sub_python_binary', 'software', 'note'), detail: N.sub_release_unchecked.d });
			else out.push(result('sub_python_binary', 'software', 'fail'));
		}
	}

	/* hackatime */
	input.onStage?.('hackatime');
	if (!hackatime || !hackatime.connected) {
		out.push({ ...result('hk_hours_logged', 'hackatime', 'note'), detail: 'optional — connect hackatime on the home page to check hours' });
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

/* ── release assets ───────────────────────────────────────────────── */

interface ReleaseInfo {
	/** binaries: a release carries an installable build; no-binaries: releases exist but carry no build; none: no releases; unknown: the host couldn't tell us */
	state: 'binaries' | 'no-binaries' | 'none' | 'unknown';
	/** asset names that look like builds (source archives excluded) */
	assets: string[];
}

/** asset names that are installable builds rather than source archives */
const BINARY_ASSET = /\.(exe|msi|msix|dmg|pkg|appimage|deb|rpm|zip|tar\.gz|tgz|gz|7z|apk|aab|jar|whl|run|bin)$/i;
const SOURCE_ASSET = /(source|src)[-_./]/i;

/** copy from checkNotes onto a row (detail + optional fix) */
function withNote(n: { d: string; fix?: string }): { detail: string; fix?: string } {
	return n.fix ? { detail: n.d, fix: n.fix } : { detail: n.d };
}

/** github-only (cheap): do the recent releases carry installable builds? */
async function getReleases(parsed: ParsedRepoUrl): Promise<ReleaseInfo> {
	if (parsed.host !== 'github.com' && parsed.host !== 'www.github.com')
		return { state: 'unknown', assets: [] };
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
		if (!res.ok) {
			if (res.status === 403 || res.status === 429)
				console.warn('[releases] github api rate-limited — release check skipped (set GITHUB_TOKEN)');
			return { state: 'unknown', assets: [] };
		}
		const releases = await res.json();
		if (!Array.isArray(releases) || releases.length === 0) return { state: 'none', assets: [] };
		const assets = releases.flatMap((r: any) =>
			Array.isArray(r?.assets) ? r.assets.map((a: any) => String(a?.name ?? '')) : []
		);
		const builds = assets.filter((n) => BINARY_ASSET.test(n) && !SOURCE_ASSET.test(n));
		return { state: builds.length > 0 ? 'binaries' : 'no-binaries', assets: builds };
	} catch {
		return { state: 'unknown', assets: [] };
	}
}

/* ── python detection ─────────────────────────────────────────────── */

/** a mostly-python project (a node/rust/… app with a stray .py script isn't one) */
function isPythonProject(snapshot: RepoSnapshot): boolean {
	const paths = snapshot.files.map((f) => f.path);
	const pyFiles = paths.filter((p) => /\.py$/i.test(p)).length;
	if (pyFiles === 0) return false;
	if (paths.some((p) => RX.pyManifest.test(p))) return true;
	const otherRootManifest = paths.some((p) =>
		/^(package\.json|Cargo\.toml|go\.mod|pom\.xml|build\.gradle(\.kts)?|pubspec\.yaml|Gemfile|composer\.json)$/i.test(
			p
		)
	);
	return pyFiles >= 3 && !otherRootManifest;
}

/** flask/fastapi/django/streamlit/… — a python backend is a web app, not a script to compile */
function isPythonWeb(snapshot: RepoSnapshot): boolean {
	if (snapshot.files.some((f) => RX.pyWebDeploy.test(f.path))) return true;
	const deps = snapshot.files
		.filter((f) => f.text && RX.pyManifest.test(f.path))
		.map((f) => f.text!)
		.join('\n');
	return PY_WEB_FRAMEWORK.test(deps);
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
