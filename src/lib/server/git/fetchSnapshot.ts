/**
 * download + extract a repo tarball into a lightweight in-memory snapshot.
 * we keep paths/sizes for everything and text only for review-relevant files.
 */
import { mkdtemp, rm, writeFile, mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { x as untar } from 'tar';
import type { RepoFile, RepoSnapshot } from '$lib/types';
import type { ParsedRepoUrl } from './parseUrl';
import { planRepoFetch, apiHeaders, type RepoCandidate } from './planFetch';
import { readmeImageRefs } from '../readmeImage';

const MAX_TARBALL_BYTES = 100 * 1024 * 1024; // 100 MB compressed
const MAX_EXTRACT_BYTES = 300 * 1024 * 1024; // 300 MB uncompressed
const MAX_FILES = 20_000;
// a large repo tarball can take well over 15s to stream through on a busy
// serverless egress link — the timeout covers the whole body download too
const TARBALL_TIMEOUT_MS = 90_000;
const TEXT_KEEP_MAX = 256 * 1024; // per-file cap for text retention
const IMAGE_KEEP_MAX = 400 * 1024; // per-image cap for the report card

// tree fallback (github only): the tarball path is skipped entirely when a
// repo is too big, and only review-relevant files are fetched individually
const MAX_TEXT_FETCH = 200; // at most this many small text files via raw.githubusercontent
const RAW_FETCH_TIMEOUT_MS = 10_000;
const RAW_CONCURRENCY = 8;
const TREE_SKIP_PREFIX = /(^|\/)(node_modules|\.git|vendor|\.venv|venv|dist|build)(\/|$)/;

const TEXT_NAME_PATTERNS = [
	/^readme(\.\w+)?$/i,
	/^licen[cs]e?(\.\w+)?$/i,
	/^copying(\.\w+)?$/i,
	/^\.gitignore$/i,
	/^\.env(\.\w+)?$/i,
	/^secrets\.(json|ya?ml|toml)$/i,
	/^package\.json$/i,
	/^journal\.md$/i,
	/^devlog\.md$/i,
	/^pyproject\.toml$/i,
	/^requirements(-[\w.]+)?\.txt$/i,
	/bom[^\/]*\.(csv|md|tsv|xlsx|ods)$/i,
	/wiring[^\/]*\.md$/i,
	/faq\.md$/i
];

const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;
const LOGO_PATH = /(^|\/)(logo|icon|favicon|badge)[\w.\-]*\.(png|jpe?g|webp|gif|svg)$/i;
const IMAGE_MIME: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	webp: 'image/webp',
	gif: 'image/gif'
};

const MIME_BY_EXT = IMAGE_MIME;

/** true when the repo was too big for the tarball path (limits, not a network error) */
function isTooBig(err: unknown): boolean {
	const m = (err as Error)?.message;
	return m === 'tarball-too-big' || m === 'repo-too-big';
}

/**
 * human-readable message for a fetch failure; null when the error isn't one
 * of ours (the raw message is shown then).
 */
export function friendlyFetchError(err: unknown): string | null {
	switch ((err as Error)?.message) {
		case 'tarball-too-big':
		case 'repo-too-big':
			return 'This repository is too large to check (over 100 MB compressed). Move big files such as zips, videos, renders, 3D models or build output into GitHub Releases or Git LFS, then try again.';
		case 'tarball-http-404':
			return 'Could not find a downloadable archive for this repository. Check that the URL is correct and the repository is public.';
		case 'no-candidates':
			return 'Could not work out which branch to download for this repository.';
		default:
			return null;
	}
}

export async function fetchRepoSnapshot(
	parsed: ParsedRepoUrl,
	onLog?: (line: string) => void
): Promise<RepoSnapshot> {
	onLog?.(`repo: ${parsed.label} on ${parsed.host}`);
	const { candidates, commitCount, commitCountIsFloor } = await planRepoFetch(parsed);
	onLog?.(
		`branches to try: ${candidates.map((c) => c.branch).join(', ') || '—'} · commit count: ${commitCount ?? 'unknown'}${commitCountIsFloor ? '+' : ''}`
	);
	if (candidates.length === 0) throw new Error('no-candidates');

	let firstErr: unknown = null;
	for (const candidate of candidates) {
		try {
			return await downloadAndSnapshot(parsed, candidate, commitCount, commitCountIsFloor, onLog);
		} catch (err) {
			firstErr ??= err;
			onLog?.(`${candidate.branch}: ${(err as Error)?.message ?? err}`);
			// too big for the tarball path — on github we can list the tree and
			// pull only the review-relevant files instead of everything
			if (isTooBig(err) && isGithub(parsed)) {
				try {
					return await snapshotViaTree(parsed, candidate, commitCount, commitCountIsFloor, onLog);
				} catch (treeErr) {
					onLog?.(`tree fallback: ${(treeErr as Error)?.message ?? treeErr}`);
					// the size error explains the situation better than a fallback hiccup
					continue;
				}
			}
		}
	}
	// surface the preferred branch's real error (e.g. a timeout) instead of
	// letting a later fallback branch's 404 overwrite it
	throw firstErr ?? new Error('fetch-failed');
}

function isGithub(p: ParsedRepoUrl): boolean {
	return p.host === 'github.com' || p.host === 'www.github.com';
}

/** true for a file whose text we keep for the checks (small + review-relevant) */
function keepText(f: RepoFile): boolean {
	const base = f.path.split('/').pop() ?? f.path;
	return (
		f.size <= TEXT_KEEP_MAX &&
		(TEXT_NAME_PATTERNS.some((rx) => rx.test(base)) || TEXT_NAME_PATTERNS.some((rx) => rx.test(f.path)))
	);
}

/**
 * github-only fallback for repos over the size limits: the git trees api
 * gives every path + size (all the checks need for most files), then only the
 * small review-relevant text files and a report-card image are fetched from
 * raw.githubusercontent.
 */
async function snapshotViaTree(
	parsed: ParsedRepoUrl,
	candidate: RepoCandidate,
	commitCount: number | null,
	commitCountIsFloor: boolean | undefined,
	onLog?: (line: string) => void
): Promise<RepoSnapshot> {
	onLog?.(`${candidate.branch}: too big for a tarball, listing the file tree instead…`);
	const res = await fetch(
		`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(candidate.branch)}?recursive=1`,
		{ headers: apiHeaders(), signal: AbortSignal.timeout(15_000) }
	);
	if (!res.ok) throw new Error(`tree-http-${res.status}`);
	const tree = await res.json();
	if (!Array.isArray(tree?.tree)) throw new Error('tree-empty');

	const files: RepoFile[] = [];
	let totalBytes = 0;
	for (const entry of tree.tree as Array<{ path?: string; type?: string; size?: number }>) {
		if (files.length >= MAX_FILES) break;
		if (entry.type !== 'blob' || typeof entry.path !== 'string') continue;
		const size = typeof entry.size === 'number' ? entry.size : 0;
		files.push({ path: entry.path, size });
		totalBytes += size;
	}
	if (tree.truncated === true) onLog?.('tree fallback: github truncated the listing — very large repos may be partially checked');
	onLog?.(`scanned ${files.length} files (${(totalBytes / 1_000_000).toFixed(1)} MB, not downloaded)`);

	const rawBase = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${candidate.branch
		.split('/')
		.map(encodeURIComponent)
		.join('/')}/`;
	const fetchOne = async (path: string): Promise<Buffer | null> => {
		try {
			const r = await fetch(rawBase + path.split('/').map(encodeURIComponent).join('/'), {
				headers: { 'user-agent': 'preview.hackclub.tools (sveltekit)' },
				signal: AbortSignal.timeout(RAW_FETCH_TIMEOUT_MS)
			});
			if (!r.ok) return null;
			return Buffer.from(await r.arrayBuffer());
		} catch {
			return null;
		}
	};

	// text for review-relevant files (dependency folders are never relevant)
	const wanted = files.filter((f) => keepText(f) && !TREE_SKIP_PREFIX.test(f.path)).slice(0, MAX_TEXT_FETCH);
	onLog?.(`fetching ${wanted.length} small text files…`);
	await mapLimit(wanted, RAW_CONCURRENCY, async (f) => {
		const buf = await fetchOne(f.path);
		if (buf && buf.byteLength <= TEXT_KEEP_MAX) f.text = buf.toString('utf8');
	});

	const snapshot = await assembleSnapshot(
		parsed,
		candidate.branch,
		commitCount,
		commitCountIsFloor,
		files,
		totalBytes,
		(path) => fetchOne(path).then((b) => {
			if (!b) throw new Error('raw-fetch-failed');
			return b;
		}),
		onLog
	);
	onLog?.('tree fallback done');
	return snapshot;
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
	let next = 0;
	const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
		while (next < items.length) await fn(items[next++]);
	});
	await Promise.all(workers);
}

async function downloadAndSnapshot(
	parsed: ParsedRepoUrl,
	candidate: RepoCandidate,
	commitCount: number | null,
	commitCountIsFloor: boolean | undefined,
	onLog?: (line: string) => void
): Promise<RepoSnapshot> {
	onLog?.(`downloading tarball (${candidate.branch})…`);
	const res = await fetch(candidate.tarballUrl, {
		headers: { 'user-agent': 'preview.hackclub.tools (sveltekit)' },
		redirect: 'follow',
		signal: AbortSignal.timeout(TARBALL_TIMEOUT_MS)
	});
	if (!res.ok || !res.body) throw new Error(`tarball-http-${res.status}`);

	const len = Number(res.headers.get('content-length') ?? 0);
	if (len > MAX_TARBALL_BYTES) throw new Error('tarball-too-big');

	const chunks: Uint8Array[] = [];
	let received = 0;
	const reader = res.body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		received += value.byteLength;
		if (received > MAX_TARBALL_BYTES) {
			await reader.cancel();
			throw new Error('tarball-too-big');
		}
		chunks.push(value);
	}

	const tarball = Buffer.concat(chunks.map((c) => Buffer.from(c)));
	onLog?.(`downloaded ${(tarball.length / 1_000_000).toFixed(1)} MB, unpacking…`);
	return await extractSnapshot(parsed, candidate.branch, commitCount, commitCountIsFloor, tarball, onLog);
}

async function extractSnapshot(
	parsed: ParsedRepoUrl,
	branch: string,
	commitCount: number | null,
	commitCountIsFloor: boolean | undefined,
	tarball: Buffer,
	onLog?: (line: string) => void
): Promise<RepoSnapshot> {
	const dir = await mkdtemp(join(tmpdir(), 'preview-'));
	const tgz = join(dir, 'repo.tar.gz');
	const out = join(dir, 'out');
	try {
		await writeFile(tgz, tarball);
		await mkdir(out, { recursive: true });
		await untar({ file: tgz, cwd: out });

		// tarballs have a single top-level folder (owner-repo-sha/) — descend into it
		let root = out;
		const top = await readdir(out, { withFileTypes: true });
		const dirs = top.filter((e) => e.isDirectory());
		if (top.length >= 1 && dirs.length === 1) root = join(out, dirs[0].name);

		const files: RepoFile[] = [];
		let totalBytes = 0;

		await walk(root, root, files, () => {
			/* size accounting happens in walk */
		});
		onLog?.(`scanned ${files.length} files`);

		for (const f of files) totalBytes += f.size;
		if (totalBytes > MAX_EXTRACT_BYTES) throw new Error('repo-too-big');

		return await assembleSnapshot(
			parsed,
			branch,
			commitCount,
			commitCountIsFloor,
			files,
			totalBytes,
			(path) => readFile(join(root, path)),
			onLog
		);
	} finally {
		await rm(dir, { recursive: true, force: true }).catch(() => {});
	}
}

/**
 * everything after the file list exists: attach text for review-relevant
 * files, pick the report-card image, shape the snapshot. `readBytes` is the
 * local-extracted tarball or a per-file remote fetch — it may throw, which
 * just skips that file.
 */
async function assembleSnapshot(
	parsed: ParsedRepoUrl,
	branch: string,
	commitCount: number | null,
	commitCountIsFloor: boolean | undefined,
	files: RepoFile[],
	totalBytes: number,
	readBytes: (path: string) => Promise<Buffer>,
	onLog?: (line: string) => void
): Promise<RepoSnapshot> {
	{
		// attach text for relevant files
		for (const f of files) {
			if (keepText(f)) {
				try {
					f.text = await readBytes(f.path).then((b) => b.toString('utf8'));
				} catch {
					/* binary-looking, skip */
				}
			}
		}

		// top-level README, if any — needed below for the report-card image fallback
		const readmeFile =
			files.find((f) => /^readme\.md$/i.test(f.path) && f.text) ??
			files.find((f) => /^readme(\.\w+)?$/i.test(f.path) && f.text) ??
			null;

		// report-card image: the README's first *embedded* project image wins
		// (same "real image" definition as the readme_has_image check — no
		// badges/shields/logos), so the card always mirrors the checklist row.
		let screenshotDataUrl: string | null = null;
		const readmeRefs = readmeFile?.text ? readmeImageRefs(readmeFile.text) : [];
		const readmeDir = readmeFile?.path.includes('/')
			? readmeFile.path.split('/').slice(0, -1).join('/') + '/'
			: '';
		for (const ref of readmeRefs) {
			if (screenshotDataUrl) break;
			if (/^https?:\/\//i.test(ref)) {
				// remote image (github user-attachments, cdn, …) — fetch it
				try {
					const res = await fetch(ref, {
						headers: { 'user-agent': 'preview.hackclub.tools (screenshot fetch)' },
						redirect: 'follow',
						signal: AbortSignal.timeout(8000)
					});
					const mime = (res.headers.get('content-type') ?? '').split(';')[0].trim();
					if (res.ok && mime.startsWith('image/')) {
						const buf = Buffer.from(await res.arrayBuffer());
						if (buf.byteLength > 0 && buf.byteLength <= IMAGE_KEEP_MAX) {
							screenshotDataUrl = `data:${mime};base64,${buf.toString('base64')}`;
							onLog?.(`report card image ← ${ref}`);
						}
					}
				} catch {
					/* remote image unreachable */
				}
			} else if (!ref.startsWith('data:')) {
				// repo-relative path — resolve it against the extracted tarball.
				// url-decode first (README authors link "my screenshot.png" as %20)
				let rel = ref;
				try {
					rel = decodeURIComponent(ref);
				} catch {
					/* malformed % — try as-is */
				}
				rel = rel.replace(/^\.?\//, '');
				const repoPath = (readmeDir + rel).replace(/^\.\//, '');
				const f = files.find((x) => x.path === repoPath);
				if (f && IMAGE_EXT.test(f.path) && f.size > 0 && f.size <= IMAGE_KEEP_MAX) {
					try {
						const buf = await readBytes(f.path);
						const ext = (f.path.split('.').pop() ?? 'png').toLowerCase();
						screenshotDataUrl = `data:${MIME_BY_EXT[ext] ?? 'image/png'};base64,${buf.toString('base64')}`;
						onLog?.(`report card image ← ${f.path} (readme-embedded)`);
					} catch {
						/* unreadable */
					}
				}
			}
		}

		// fallback: any screenshot-ish image file in the repo (logos excluded,
		// same spirit as the check)
		if (!screenshotDataUrl) {
			const imgCandidates = files
				.filter(
					(f) => IMAGE_EXT.test(f.path) && f.size > 0 && f.size <= IMAGE_KEEP_MAX && !LOGO_PATH.test(f.path)
				)
				.map((f) => ({ path: f.path, score: imageScore(f.path) }))
				.sort((a, b) => b.score - a.score);
			const image = imgCandidates[0] ?? null;
			if (image) {
				try {
					const buf = await readBytes(image.path);
					const ext = (image.path.split('.').pop() ?? 'png').toLowerCase();
					screenshotDataUrl = `data:${MIME_BY_EXT[ext] ?? 'image/png'};base64,${buf.toString('base64')}`;
				} catch {
					/* ignore */
				}
			}
		}

		return {
			label: parsed.label,
			webUrl: parsed.webUrl,
			host: parsed.host,
			owner: parsed.owner,
			repo: parsed.repo,
			branch,
			commitCount,
			commitCountIsFloor,
			files,
			totalBytes,
			readme: readmeFile ? { path: readmeFile.path, text: readmeFile.text! } : null,
			screenshotDataUrl
		};
	}
}

async function walk(
	root: string,
	dir: string,
	out: RepoFile[],
	onFile: (abs: string) => void
): Promise<void> {
	if (out.length >= MAX_FILES) return;
	let entries;
	try {
		entries = await readdir(dir, { withFileTypes: true });
	} catch {
		return;
	}
	for (const entry of entries) {
		if (out.length >= MAX_FILES) return;
		const abs = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (entry.name === '.git') continue;
			await walk(root, abs, out, onFile);
		} else if (entry.isFile()) {
			try {
				const s = await stat(abs);
				out.push({ path: toPosix(relative(root, abs)), size: s.size });
				onFile(abs);
			} catch {
				/* race, skip */
			}
		}
	}
}

function toPosix(p: string): string {
	return p.split('\\').join('/');
}

/** prefer images named like screenshots; then shallow paths; then docs/img folders */
function imageScore(path: string): number {
	const p = path.toLowerCase();
	let score = 0;
	if (/screenshot|demo|preview|cover|banner|hero|photo/.test(p)) score += 10;
	const depth = p.split('/').length;
	score += Math.max(0, 6 - depth);
	if (/^(img|images|docs|assets|media|pictures)\//.test(p)) score += 3;
	if (/readme/.test(p)) score += 1;
	return score;
}
