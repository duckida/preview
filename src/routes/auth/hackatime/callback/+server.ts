import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { htExchangeCode } from '$lib/server/hackatime';

export const GET: RequestHandler = async ({ url, cookies }) => {
	const fail = (reason: string): never => {
		redirect(302, `/?hk=${reason}`);
	};

	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const expected = cookies.get('pv_hk_state');
	cookies.delete('pv_hk_state', { path: '/' });

	if (url.searchParams.get('error')) fail('denied');
	if (!code || !state || !expected || state !== expected) fail('bad-state');

	let parsed: { n?: string; next?: string } = {};
	try {
		parsed = JSON.parse(Buffer.from(state!, 'base64url').toString());
	} catch {
		fail('bad-state');
	}

	const token = await htExchangeCode(url.origin, code!).catch(() => null);
	if (!token) fail('exchange-failed');

	cookies.set('pv_hk', token!, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: url.protocol === 'https:',
		maxAge: 60 * 60 * 24 * 30
	});

	const next = typeof parsed.next === 'string' && parsed.next.startsWith('/') ? parsed.next : '/';
	redirect(302, next);
};
