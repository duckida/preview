import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { htAuthorizeUrl, htConfigured } from '$lib/server/hackatime';

function toB64(json: unknown): string {
	return Buffer.from(JSON.stringify(json)).toString('base64url');
}

export const GET: RequestHandler = ({ url, cookies }) => {
	if (!htConfigured()) redirect(302, '/?hk=not-configured');
	const state = toB64({ n: crypto.randomUUID(), next: url.searchParams.get('next') ?? '/' });
	cookies.set('pv_hk_state', state, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: url.protocol === 'https:',
		maxAge: 600
	});
	redirect(302, htAuthorizeUrl(url.origin, state));
};
