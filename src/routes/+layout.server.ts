import { env } from '$env/dynamic/private';
import { footer } from '$lib/strings';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => {
	const sha = env.VERCEL_GIT_COMMIT_SHA?.trim();
	return {
		build: { id: sha ? sha.slice(0, 7) : 'dev', url: footer.buildUrl }
	};
};
