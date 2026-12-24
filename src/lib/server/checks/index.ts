/**
 * the pre-review engine: turns a repo snapshot + user inputs into the
 * friendly checklist a first-pass reviewer would otherwise write by hand.
 */
import { checks as S, hoursText } from '$lib/strings';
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
}

function result(
	id: keyof typeof S,
	group: CheckGroup,
	severity: CheckSeverity,
	vars?: Record<string, unknown>
): CheckResult {
	const s = S[id] as { t: string; d?: string; fix?: string | ((vars: any) => string) };
	const fix =
		severity === 'warn' || severity === 'fail'
			? typeof s.fix === 'function'
				? s.fix(vars ?? {})
				: s.fix
			: undefined;
	return { id, group, severity, title: s.t, detail: s.d, fix };
}

/* ── file-list classification ─────────────────────────────────────── */

const RX = {
	license: /^(licen[cs]e?|copying|notice)(\.[a-z]+)?$/i,
	gitignore: /^\.gitignore$/i,
	junk: /(^|\/)(node_modules|__pycache__|\.idea|\.vscode|\.DS_Store|Thumbs\.db)(\/|$)/i,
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
	readmeImageMd: /!\[[^\]]*\]\((?!https?:\/\/[^)]*badge)[^)]+\)/i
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

	/* repo basics */
	out.push(result('repo_accessible', 'repo', 'pass'));

	if (snapshot.commitCount === null) {
		out.push({ ...result('multiple_commits', 'repo', 'note'), detail: 'host didn’t expose a commit count' });
	} else if (snapshot.commitCount > 1) {
		out.push(result('multiple_commits', 'repo', 'pass'));
	} else {
		out.push(result('multiple_commits', 'repo', 'warn'));
	}

	const rootFiles = paths.filter(
		(p) => !p.includes('/') && !/^\./.test(p) && !RX.license.test(p) && !/^readme(\.\w+)?$/i.test(p)
	);
	if (rootFiles.length <= 12) out.push(result('root_not_cluttered', 'repo', 'pass'));
	else out.push(result('root_not_cluttered', 'repo', 'warn', { rootFiles: rootFiles.length }));

	const junk = paths.filter((p) => RX.junk.test(p)).slice(0, 5);
	if (junk.length === 0) out.push(result('no_junk_files', 'repo', 'pass'));
	else out.push(result('no_junk_files', 'repo', 'warn', { files: junk.join(', ') }));

	const secrets = paths.filter((p) => RX.secret.test(p)).slice(0, 5);
	if (secrets.length === 0) out.push(result('no_secrets', 'repo', 'pass'));
	else out.push(result('no_secrets', 'repo', 'fail', { files: secrets.join(', ') }));

	if (has(RX.license)) out.push(result('license_present', 'repo', 'pass'));
	else out.push(result('license_present', 'repo', 'warn'));

	if (has(RX.gitignore)) out.push(result('gitignore_present', 'repo', 'pass'));
	else out.push(result('gitignore_present', 'repo', 'note'));

	/* readme */
	const readme = snapshot.readme;
	if (!readme) {
		out.push(result('readme_present', 'readme', 'fail'));
	} else {
		out.push(result('readme_present', 'readme', 'pass'));

		const prose = readme.text
			.replace(/```[\s\S]*?```/g, ' ')
			.replace(/^#+\s.*$/gm, ' ')
			.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
			.replace(/\[[^\]]*\]\([^)]*\)/g, ' ')
			.replace(/[*_`>-]/g, ' ')
			.trim();
		if (prose.length >= 120) out.push(result('readme_has_description', 'readme', 'pass'));
		else out.push(result('readme_has_description', 'readme', 'warn'));

		const setupRx =
			/\b(install|setup|getting started|quick\s?start|how to (run|build|play|use|flash)|usage|npm i|npm install|pnpm|yarn |pip install|cargo (run|build)|make |platformio|wiring up|assembly|putting it together)\b/i;
		if (setupRx.test(readme.text)) out.push(result('readme_has_setup', 'readme', 'pass'));
		else out.push(result('readme_has_setup', 'readme', type === 'hardware' ? 'fail' : 'warn'));

		if (RX.readmeImageMd.test(readme.text) || snapshot.files.some((f) => /\.(png|jpe?g|webp|gif)$/i.test(f.path)))
			out.push(result('readme_has_media', 'readme', 'pass'));
		else out.push(result('readme_has_media', 'readme', 'warn'));
	}

	/* demo / playable link */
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
		if (reach === 'ok') out.push(result('demo_reachable', 'demo', 'pass'));
		else if (reach === 'blocked')
			out.push({
				...result('demo_reachable', 'demo', 'warn'),
				detail: 'request was blocked — fine if there’s bot protection, bad if there’s a login wall'
			});
		else out.push(result('demo_reachable', 'demo', 'warn'));
	}

	/* hardware-only checks */
	if (type === 'hardware') {
		const bom = find(RX.bom);
		if (bom) {
			out.push(result('hw_bom', 'hardware', 'pass'));
		} else {
			out.push(result('hw_bom', 'hardware', 'fail'));
		}

		const hasPcb = has(RX.pcbSource) || has(RX.schematicSource);
		const hasGerbersOnly = !hasPcb && has(RX.gerber);
		if (hasPcb) out.push(result('hw_schematic', 'hardware', 'pass'));
		else if (hasGerbersOnly)
			out.push({
				...result('hw_schematic', 'hardware', 'warn'),
				detail: 'found gerber exports but no editable pcb project files'
			});

		if (!hasPcb) {
			if (has(RX.wiring)) out.push(result('hw_wiring_diagram', 'hardware', 'pass'));
			else out.push(result('hw_wiring_diagram', 'hardware', 'warn'));
		}

		const hasMesh = has(RX.mesh3d);
		const hasCad = has(RX.cadSource);
		if (hasMesh && !hasCad) {
			const stlOnly = paths.filter((p) => RX.mesh3d.test(p)).slice(0, 3).join(', ');
			out.push(result('hw_cad_modifiable', 'hardware', 'warn', { stlOnly }));
		} else if (hasCad) {
			out.push(result('hw_cad_modifiable', 'hardware', 'pass'));
		}
		// no 3D files at all → skip the CAD check entirely (project may be fully mechanical/PCB)

		const electronics = hasPcb || has(RX.wiring) || has(RX.gerber);
		if (has(RX.firmware)) out.push(result('hw_firmware', 'hardware', 'pass'));
		else if (electronics) out.push(result('hw_firmware', 'hardware', 'note'));

		if (ysws?.requiresJournal) {
			if (has(RX.journal)) out.push(result('hw_journal', 'ysws', 'pass'));
			else out.push(result('hw_journal', 'ysws', 'fail'));
		}
	}

	/* hackatime */
	if (!hackatime || !hackatime.connected) {
		out.push({ ...result('hk_hours_logged', 'hackatime', 'note'), detail: 'connect hackatime on the home page to check hours' });
	} else if (hackatime.selected.length === 0) {
		out.push(result('hk_projects_selected', 'hackatime', 'note'));
	} else {
		out.push(result('hk_projects_selected', 'hackatime', 'pass'));
		const total = hackatime.selected.reduce((sum, p) => sum + p.totalSeconds, 0);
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
			sizeMB: Math.round((snapshot.totalBytes / 1_000_000) * 10) / 10,
			readmeWords: snapshot.readme ? snapshot.readme.text.split(/\s+/).filter(Boolean).length : null,
			hoursLogged,
			checksPassed: `${passed}/${scorable.length}`
		},
		projectName: h1 ?? snapshot.repo,
		screenshotDataUrl: snapshot.screenshotDataUrl,
		checks: checksList
	};
}
