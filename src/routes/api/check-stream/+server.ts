import type { RequestHandler } from './$types';
import { parseRepoUrl } from '$lib/server/git/parseUrl';
import { fetchRepoSnapshot, friendlyFetchError } from '$lib/server/git/fetchSnapshot';
import { runChecks, buildReport, type CheckInput } from '$lib/server/checks';
import { htProjects } from '$lib/server/hackatime';
import { findYsws } from '$lib/data/ysws';
import type { ProjectType } from '$lib/types';

/**
 * SSE endpoint: streams stage/log events while the check runs, ends with a
 * `report` event (or `failed`). the /check page consumes this.
 */
export const GET: RequestHandler = ({ url, locals }) => {
	const repoParam = url.searchParams.get('repo')?.trim() ?? '';

	const stream = new ReadableStream<string>({
		async start(controller) {
			const send = (data: unknown) => {
				try {
					controller.enqueue(`data: ${JSON.stringify(data)}\n\n`);
				} catch {
					/* client went away */
				}
			};
			const log = (line: string) => send({ type: 'log', line });
			let stageIdx = 0;
			const stage = (key: string) => send({ type: 'stage', key, i: ++stageIdx, n: 8 });

			try {
				const parsed = parseRepoUrl(repoParam);
				if (!parsed) {
					send({ type: 'failed', message: 'unparseable repo url' });
					return;
				}

				const type: ProjectType = url.searchParams.get('type') === 'hardware' ? 'hardware' : 'software';
				const demoUrl = url.searchParams.get('demo')?.trim() || null;
				const ysws = findYsws(url.searchParams.get('ysws'));
				const hkSelected = url.searchParams.getAll('hk').map((s) => s.trim()).filter(Boolean);

				stage('fetch');
				const snapshot = await fetchRepoSnapshot(parsed, log);

				// let the /check page swap its decorative sample for the real readme.
				// always sent, so the page stops saying "fetching" even without a README
				send({
					type: 'readme',
					name: snapshot.readme?.path ?? null,
					missing: !snapshot.readme?.text,
					lines: (snapshot.readme?.text ?? '')
						.split('\n')
						.slice(0, 64)
						.map((l) => {
							l = l.replace(/\s+$/, '');
							return l.length > 96 ? l.slice(0, 93) + '…' : l;
						})
				});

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

				const input: CheckInput = {
					snapshot,
					parsed,
					type,
					demoUrl,
					ysws,
					hackatime,
					onStage: stage,
					onLog: log
				};
				const checksList = await runChecks(input);
				stage('wrap');
				send({ type: 'report', report: buildReport(input, checksList) });
			} catch (err) {
				const raw = String((err as Error)?.message ?? err);
				send({ type: 'failed', message: friendlyFetchError(err) ?? `check failed: ${raw}` });
			} finally {
				controller.close();
			}
		}
	});

	return new Response(stream, {
		headers: {
			'content-type': 'text/event-stream; charset=utf-8',
			'cache-control': 'no-cache, no-transform'
		}
	});
};
