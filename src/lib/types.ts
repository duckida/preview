/** shared types between server engine and UI */

export type ProjectType = 'hardware' | 'software';

export type CheckSeverity = 'pass' | 'warn' | 'fail' | 'note';

export type CheckGroup = 'repo' | 'readme' | 'demo' | 'hardware' | 'software' | 'hackatime' | 'ysws';

export interface CheckResult {
	id: string;
	group: CheckGroup;
	severity: CheckSeverity;
	title: string;
	/** imperative phrasing for the "what to do next" list */
	step?: string;
	detail?: string;
	fix?: string;
	/** bullet points listed under `fix` (e.g. each missing README detail, once) */
	fixItems?: string[];
}

export interface Ysws {
	id: string;
	name: string;
	/** homepage / info link shown in the picker */
	url?: string;
	/** which project types this program accepts */
	accepts: ProjectType[];
	/** minimum hours reviewers will expect to see logged */
	minHours?: number;
	/** whether the program requires a JOURNAL.md-style build log */
	requiresJournal?: boolean;
	/** hours are tracked with lapse — the journal must link the recordings (no listed program sets this yet) */
	usesLapse?: boolean;
	/** set when preview can (or will be able to) submit directly to this program */
	shipsFromPreview?: boolean;
	notes?: string;
}

/** one file inside a downloaded repo snapshot */
export interface RepoFile {
	/** path relative to repo root, posix separators */
	path: string;
	size: number;
	/** text content, only kept for small, review-relevant files */
	text?: string;
}

export interface RepoSnapshot {
	/** e.g. "you/your-project" */
	label: string;
	webUrl: string;
	host: string;
	owner: string;
	repo: string;
	/** branch the snapshot was taken from */
	branch: string;
	/** null when the host didn't tell us */
	commitCount: number | null;
	/** true when commitCount is only a lower bound (e.g. gitea "2+") */
	commitCountIsFloor?: boolean;
	files: RepoFile[];
	totalBytes: number;
	/** top-level README, if any */
	readme: { path: string; text: string } | null;
	/** small data-URL image extracted from the repo for the report card */
	screenshotDataUrl: string | null;
}

export interface HackatimeProjectInfo {
	name: string;
	totalSeconds: number;
}

export interface ReportMeta {
	repoLabel: string;
	type: ProjectType;
	ysws: Ysws | null;
	hackatimeProjects: string[];
	demoUrl: string | null;
}

export interface Report {
	meta: ReportMeta;
	status: 'ready' | 'almost' | 'needs-work';
	stats: {
		commits: number | null;
		commitsDisplay: string;
		files: number;
		hoursLogged: string | null;
		checksPassed: string;
	};
	projectName: string;
	screenshotDataUrl: string | null;
	checks: CheckResult[];
}
