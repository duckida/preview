/** hackatime oauth + api helpers (server-only) */
import { env } from '$env/dynamic/private';

export const HT_BASE = () => (env.HACKATIME_BASE || 'https://hackatime.hackclub.com').replace(/\/$/, '');
export const HT_CLIENT_ID = () => env.HACKATIME_CLIENT_ID ?? '';
export const HT_CLIENT_SECRET = () => env.HACKATIME_CLIENT_SECRET ?? '';
export const htConfigured = () => !!HT_CLIENT_ID();

const SCOPES = 'profile read';

export function htAuthorizeUrl(origin: string, state: string): string {
	const params = new URLSearchParams({
		client_id: HT_CLIENT_ID(),
		redirect_uri: `${origin}/auth/hackatime/callback`,
		response_type: 'code',
		scope: SCOPES,
		state
	});
	return `${HT_BASE()}/oauth/authorize?${params}`;
}

export async function htExchangeCode(origin: string, code: string): Promise<string | null> {
	const body = new URLSearchParams({
		client_id: HT_CLIENT_ID(),
		client_secret: HT_CLIENT_SECRET(),
		code,
		redirect_uri: `${origin}/auth/hackatime/callback`,
		grant_type: 'authorization_code'
	});
	const res = await fetch(`${HT_BASE()}/oauth/token`, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body,
		signal: AbortSignal.timeout(8000)
	});
	if (!res.ok) {
		console.error(
			`[hackatime] token exchange failed: HTTP ${res.status}`,
			await res.text().catch(() => '')
		);
		console.error(
			`[hackatime] debug → client_id set: ${!!HT_CLIENT_ID()}, client_secret length: ${HT_CLIENT_SECRET().length}, redirect_uri: ${origin}/auth/hackatime/callback`
		);
		return null;
	}
	const json = await res.json();
	return typeof json.access_token === 'string' ? json.access_token : null;
}

async function htGet(token: string, path: string): Promise<any | null> {
	try {
		const res = await fetch(`${HT_BASE()}${path}`, {
			headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
			signal: AbortSignal.timeout(8000)
		});
		if (!res.ok) return null;
		return await res.json();
	} catch {
		return null;
	}
}

export interface HtProject {
	name: string;
	totalSeconds: number;
}

export async function htMe(token: string): Promise<{ id: number; username?: string } | null> {
	const json = await htGet(token, '/api/v1/authenticated/me');
	if (!json) return null;
	return {
		id: json.id,
		username: json.github_username ?? (Array.isArray(json.emails) ? json.emails[0] : undefined)
	};
}

export async function htProjects(token: string): Promise<HtProject[] | null> {
	const json = await htGet(token, '/api/v1/authenticated/projects?include_archived=false');
	if (!json || !Array.isArray(json.projects)) return null;
	return json.projects
		.filter((p: any) => typeof p?.name === 'string')
		.map((p: any) => ({ name: p.name, totalSeconds: Number(p.total_seconds) || 0 }))
		.sort((a: HtProject, b: HtProject) => b.totalSeconds - a.totalSeconds);
}
