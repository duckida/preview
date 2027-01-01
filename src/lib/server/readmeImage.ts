/**
 * the one definition of "the README has a real image" — shared by the
 * readme_has_image check and the report-card preview, so they always agree.
 * badges, shields, logos and CI/workflow status svgs do not count.
 */

/* url-ish signals of a badge/shield rather than a project image */
const BAD_URL = /badge|shields\.io|logo|\/workflows?\//i;
/* alt-text signals of a badge logo etc. */
const BAD_ALT = /^(badge|logo|shield|icon|version|ci|build|license|downloads?|npm|coverage)/i;

/* group 2 = <angle-bracketed> url (may contain spaces), group 3 = plain url */
const MD_IMG = /!\[([^\]]*)\]\(\s*(?:<([^)>]+)>|([^)\s]+))(?:\s+["'][^"']*["'])?\s*\)/g;
const HTML_IMG = /<img\b[^>]*>/gi;
const HTML_SRC = /\bsrc\s*=\s*["']([^"']+)["']/i;

/**
 * every image reference embedded in the README, in document order, with
 * badges/logos filtered out. refs may be remote urls or repo-relative paths.
 */
export function readmeImageRefs(readmeText: string): string[] {
	const refs: string[] = [];
	for (const m of readmeText.matchAll(MD_IMG)) {
		const alt = m[1].trim();
		const ref = m[2] ?? m[3];
		if (BAD_ALT.test(alt) || BAD_URL.test(ref) || BAD_URL.test(alt)) continue;
		refs.push(ref);
	}
	for (const m of readmeText.matchAll(HTML_IMG)) {
		const tag = m[0];
		if (BAD_URL.test(tag)) continue;
		const ref = HTML_SRC.exec(tag)?.[1];
		if (ref && !BAD_URL.test(ref)) refs.push(ref);
	}
	return refs;
}

/** the readme_has_image check: at least one embedded project image */
export function readmeHasRealImage(readmeText: string): boolean {
	return readmeImageRefs(readmeText).length > 0;
}
