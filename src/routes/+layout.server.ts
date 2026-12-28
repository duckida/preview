import { env } from '$env/dynamic/private';
import { footer } from '$lib/strings';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => {
	const sha = env.VERCEL_GIT_COMMIT_SHA?.trim();
	return {
		build: sha
			? { id: sha.slice(0, 7), url: `${footer.buildUrl}/commit/${sha}` }
			: { id: 'dev', url: footer.buildUrl }
	};
};
