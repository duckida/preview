import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ cookies, url }) => {
	cookies.delete('pv_hk', { path: '/' });
	// hackatime's own revoke would go here if desired; local disconnect is enough for v1
	redirect(302, url.searchParams.get('next')?.startsWith('/') ? url.searchParams.get('next')! : '/');
};
