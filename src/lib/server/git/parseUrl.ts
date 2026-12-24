/** parse loose user input into a canonical {origin, owner, repo} triple */

export interface ParsedRepoUrl {
	/** e.g. "https://github.com" */
	origin: string;
	host: string;
	owner: string;
	repo: string;
	/** what we'll show in the UI: "owner/repo" */
	label: string;
	webUrl: string;
}

export function parseRepoUrl(input: string): ParsedRepoUrl | null {
	let raw = input.trim();
	if (!raw) return null;

	// git@host:owner/repo(.git)
	const ssh = raw.match(/^git@([^:]+):(.+)$/);
	if (ssh) raw = `https://${ssh[1]}/${ssh[2]}`;

	// bare "github.com/owner/repo" without protocol
	if (!/^[a-z]+:\/\//i.test(raw)) raw = `https://${raw}`;

	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return null;
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

	// strip gitlab-style "/-/" segments and trailing .git
	let pathname = url.pathname.replace(/\.git$/i, '').replace(/\/$/, '');
	pathname = pathname.replace(/\/-\/.*$/, '');

	const parts = pathname.split('/').filter(Boolean);
	if (parts.length < 2) return null;

	const [owner, repo] = parts;
	const origin = url.origin;
	const label = `${owner}/${repo}`;
	return { origin, host: url.hostname.toLowerCase(), owner, repo, label, webUrl: `${origin}/${owner}/${repo}` };
}

/** true when `maybeDemo` is really just the repo page again */
export function isRepoUrl(demoUrl: string, repo: ParsedRepoUrl): boolean {
	const demo = parseRepoUrl(demoUrl);
	if (!demo) return false;
	return (
		demo.host === repo.host &&
		demo.owner.toLowerCase() === repo.owner.toLowerCase() &&
		demo.repo.toLowerCase() === repo.repo.toLowerCase()
	);
}
