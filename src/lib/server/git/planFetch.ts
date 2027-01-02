/**
 * host-aware tarball + metadata lookup.
 * works for github, gitlab, bitbucket, codeberg/forgejo/gitea instances,
 * and does a best-effort guessing dance for unknown hosts.
 */
import { env } from '$env/dynamic/private';
import type { ParsedRepoUrl } from './parseUrl';

export interface RepoCandidate {
	branch: string;
	tarballUrl: string;
}

const UA = { 'user-agent': 'preview.hackclub.tools (sveltekit)' };

export function apiHeaders(): Record<string, string> {
	const h: Record<string, string> = { ...UA, accept: 'application/json' };
	if (env.GITHUB_TOKEN) h.authorization = `Bearer ${env.GITHUB_TOKEN}`;
	return h;
}

async function getJson(url: string): Promise<any | null> {
	try {
		const res = await fetch(url, { headers: apiHeaders(), signal: AbortSignal.timeout(8000) });
		if (!res.ok) return null;
		return await res.json();
	} catch {
		return null;
	}
}

async function getHeaders(url: string): Promise<Headers | null> {
	try {
		const res = await fetch(url, { headers: apiHeaders(), signal: AbortSignal.timeout(8000) });
		if (!res.ok) return null;
		return res.headers;
	} catch {
		return null;
	}
}

function githubCandidates(p: ParsedRepoUrl, branches: string[]): RepoCandidate[] {
	return branches.map((branch) => ({
		branch,
		tarballUrl: `https://codeload.github.com/${p.owner}/${p.repo}/tar.gz/${encodeURIComponent(branch)}`
	}));
}

function gitlabCandidates(p: ParsedRepoUrl, branches: string[]): RepoCandidate[] {
	return branches.map((branch) => ({
		branch,
		tarballUrl: `${p.origin}/${p.owner}/${p.repo}/-/archive/${encodeURIComponent(branch)}/${p.repo}-${encodeURIComponent(branch)}.tar.gz`
	}));
}

function bitbucketCandidates(p: ParsedRepoUrl, branches: string[]): RepoCandidate[] {
	return branches.map((branch) => ({
		branch,
		tarballUrl: `${p.origin}/${p.owner}/${p.repo}/get/${encodeURIComponent(branch)}.tar.gz`
	}));
}

function giteaCandidates(p: ParsedRepoUrl, branches: string[]): RepoCandidate[] {
	return branches.map((branch) => ({
		branch,
		tarballUrl: `${p.origin}/${p.owner}/${p.repo}/archive/${encodeURIComponent(branch)}.tar.gz`
	}));
}

/** default branch + candidates + commit count, best effort per host */
export async function planRepoFetch(
	p: ParsedRepoUrl
): Promise<{ candidates: RepoCandidate[]; commitCount: number | null; commitCountIsFloor?: boolean }> {
	let commitCount: number | null = null;

	if (p.host === 'github.com' || p.host === 'www.github.com') {
		const meta = await getJson(`https://api.github.com/repos/${p.owner}/${p.repo}`);
		const branches = uniqueBranches(meta?.default_branch);
		// count from link-header pagination; array length when there is no next page.
		// NEVER fabricate — wrong numbers are worse than "unknown".
		let commitCount: number | null = null;
		try {
			const res = await fetch(
				`https://api.github.com/repos/${p.owner}/${p.repo}/commits?per_page=1${meta?.default_branch ? `&sha=${encodeURIComponent(meta.default_branch)}` : ''}`,
				{ headers: apiHeaders(), signal: AbortSignal.timeout(8000) }
			);
			if (res.ok) {
				const json = await res.json();
				if (Array.isArray(json)) commitCount = parseLinkCount(res.headers) ?? json.length;
			} else if (res.status === 403 || res.status === 429) {
				console.warn('[plan] github api rate-limited — commit count unknown (set GITHUB_TOKEN)');
			}
		} catch {
			/* leave null */
		}
		return { candidates: githubCandidates(p, branches), commitCount };
	}

	if (p.host === 'gitlab.com' || p.host.endsWith('.gitlab.com')) {
		const meta = await getJson(
			`${p.origin}/api/v4/projects/${encodeURIComponent(`${p.owner}/${p.repo}`)}`
		);
		const branches = uniqueBranches(meta?.default_branch);
		const headers = await getHeaders(
			`${p.origin}/api/v4/projects/${encodeURIComponent(`${p.owner}/${p.repo}`)}/repository/commits?per_page=1`
		);
		const total = headers?.get('x-total');
		commitCount = total ? parseInt(total, 10) || null : null;
		return { candidates: gitlabCandidates(p, branches), commitCount };
	}

	if (p.host === 'bitbucket.org') {
		const meta = await getJson(`https://api.bitbucket.org/2.0/repositories/${p.owner}/${p.repo}`);
		const branches = uniqueBranches(meta?.mainbranch?.name);
		const commits = await getJson(
			`https://api.bitbucket.org/2.0/repositories/${p.owner}/${p.repo}/commits?pagelen=1`
		);
		commitCount = typeof commits?.size === 'number' ? commits.size : null;
		return { candidates: bitbucketCandidates(p, branches), commitCount };
	}

	// gitea / forgejo (codeberg.org, git.hackclub.com, self-hosted…) — probe any
	// host for the gitea api; fall through to tarball guessing if it's not there
	{
		const meta = await getJson(`${p.origin}/api/v1/repos/${p.owner}/${p.repo}`);
		if (meta?.default_branch) {
			const branches = uniqueBranches(meta.default_branch);
			// gitea's commits endpoint doesn't expose a total count — fetch 2 and
			// treat "2" as "more than one", which is all the check needs
			try {
				const res = await fetch(
					`${p.origin}/api/v1/repos/${p.owner}/${p.repo}/commits?limit=2&sha=${encodeURIComponent(meta.default_branch)}`,
					{ headers: apiHeaders(), signal: AbortSignal.timeout(8000) }
				);
				if (res.ok) {
					const items = await res.json();
					if (Array.isArray(items)) commitCount = items.length;
				}
			} catch {
				/* leave null */
			}
			return { candidates: giteaCandidates(p, branches), commitCount, commitCountIsFloor: commitCount === 2 };
		}
	}

	// unknown host: guess gitlab-style then gitea-style naming, common branches
	const branches = uniqueBranches();
	return {
		candidates: [...gitlabCandidates(p, branches), ...giteaCandidates(p, branches)],
		commitCount: null
	};
}

function uniqueBranches(preferred?: string | null): string[] {
	return [...new Set([preferred, 'main', 'master'].filter(Boolean))] as string[];
}

/** parse "…page=42>; rel=last" out of a github-style Link header */
function parseLinkCount(headers: Headers | null): number | null {
	const link = headers?.get('link');
	if (!link) return null;
	const m = link.match(/[?&]page=(\d+)>;\s*rel="last"/);
	return m ? parseInt(m[1], 10) : 1;
}
