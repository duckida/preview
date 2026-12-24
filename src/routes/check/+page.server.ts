import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// the actual checking is streamed from /api/check-stream (see +page.svelte);
// this page shell just validates the basics.
export const load: PageServerLoad = ({ url }) => {
	if (!url.searchParams.get('repo')?.trim()) redirect(302, '/');
	return {};
};
