import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { parseRepoUrl } from '$lib/server/git/parseUrl';
import { fetchRepoSnapshot } from '$lib/server/git/fetchSnapshot';
import { runChecks, buildReport, type CheckInput } from '$lib/server/checks';
import { htProjects } from '$lib/server/hackatime';
import { findYsws } from '$lib/data/ysws';
import type { ProjectType } from '$lib/types';

export const load: PageServerLoad = async ({ url, locals }) => {
	const repoParam = url.searchParams.get('repo')?.trim();
	if (!repoParam) redirect(302, '/');

	const parsed = parseRepoUrl(repoParam);
	if (!parsed) error(400, 'unparseable repo url');

	const type: ProjectType = url.searchParams.get('type') === 'hardware' ? 'hardware' : 'software';
	const demoUrl = url.searchParams.get('demo')?.trim() || null;
	const ysws = findYsws(url.searchParams.get('ysws'));
	const hkSelected = url.searchParams.getAll('hk').map((s) => s.trim()).filter(Boolean);

	let snapshot;
	try {
		snapshot = await fetchRepoSnapshot(parsed);
	} catch (err) {
		console.error('repo fetch failed', { url: repoParam, err });
		return {
			failed: true as const,
			repoUrl: repoParam,
			reason: String((err as Error)?.message ?? err)
		};
	}

	let hackatime: CheckInput['hackatime'] = null;
	if (locals.hackatimeToken) {
		const projects = await htProjects(locals.hackatimeToken);
		if (projects) {
			const wanted = new Set(hkSelected.map((s) => s.toLowerCase()));
			hackatime = {
				connected: true,
				selected: projects
					.filter((p) => wanted.has(p.name.toLowerCase()))
					.map((p) => ({ name: p.name, totalSeconds: p.totalSeconds }))
			};
		}
	}

	const input: CheckInput = { snapshot, parsed, type, demoUrl, ysws, hackatime };
	const checksList = await runChecks(input);

	return {
		failed: false as const,
		report: buildReport(input, checksList)
	};
};
