import type { PageServerLoad } from './$types';
import { htConfigured, htMe, htProjects } from '$lib/server/hackatime';
import { yswsPrograms } from '$lib/data/ysws';

export const load: PageServerLoad = async ({ locals, url }) => {
	let hackatime:
		| { state: 'configured-logged-out' }
		| { state: 'not-configured' }
		| { state: 'connected'; username: string | null; projects: { name: string; totalSeconds: number }[] } = {
		state: htConfigured() ? 'configured-logged-out' : 'not-configured'
	};

	if (locals.hackatimeToken && htConfigured()) {
		const [me, projects] = await Promise.all([
			htMe(locals.hackatimeToken),
			htProjects(locals.hackatimeToken)
		]);
		if (projects) {
			hackatime = { state: 'connected', username: me?.username ?? null, projects };
		}
		// if the api call failed we quietly stay logged-out (token may be revoked)
	}

	return {
		yswsPrograms,
		hackatime,
		hkNotice: url.searchParams.get('hk') // e.g. denied / exchange-failed / not-configured
	};
};
