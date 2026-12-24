import type { Ysws, CheckSeverity, RepoSnapshot } from '$lib/types';

/**
 * ─────────────────────────────────────────────────────────────────────────
 *  ALL USER-FACING STRINGS LIVE IN THIS ONE FILE.
 *  Editing copy? You only ever need to touch this file.
 * ─────────────────────────────────────────────────────────────────────────
 */

export const app = {
	name: 'preview',
	// set to null to hide
	tagline: 'pre-review for hack club shippers'
} as const;

export const nav = {
	newCheck: 'new check',
	github: 'github'
} as const;

export const home = {
	heroTitle: 'preview',
	heroLead:
		'link your repo, get a friendly checklist of what a reviewer would flag — before you ship.',
	repoLabel: 'Repository URL',
	repoPlaceholder: 'https://github.com/you/your-project',
	repoHint: 'github, gitlab, bitbucket, codeberg, gitea… any public git host',
	demoLabel: 'Demo URL (optional)',
	demoPlaceholder: 'https://your-demo.vercel.app',
	demoHint: 'playable link, hosted build, or — for hardware — a demo video',
	typeLabel: 'Project type',
	typeHardware: 'hardware',
	typeSoftware: 'software',
	yswsLabel: 'Select YSWS (optional)',
	yswsNone: 'not sure yet / not listed',
	yswsPick: 'pick one…',
	yswsHint: 'tailors the checklist to the program’s rules',
	hackatimeLabel: 'Select hackatime project(s) (optional)',
	hackatimeHint: 'so preview can check your logged hours',
	hackatimeConnect: 'connect hackatime',
	hackatimeConnected: (vars: { username: string }) => `connected as @${vars.username}`,
	hackatimeDisconnect: 'disconnect',
	hackatimeNotConfigured:
		'hackatime login isn’t configured on this instance yet (missing HACKATIME_CLIENT_ID)',
	hackatimeProjectsNone: 'no hackatime projects found on your account yet',
	hackatimeSelected: (n: number) => (n === 1 ? '1 project selected' : `${n} projects selected`),
	hackatimePickNone: 'no projects selected',
	mustConnect: 'link hackatime first — hours are half the review!',
	submit: 'GO!',
	loading: 'fetching your repo and running checks…',
	loadingHint: 'first-time fetches of big repos can take a few seconds',
	howItWorksTitle: 'how it works',
	howItWorks: [
		'preview reads your public repo (nothing is stored)',
		'it runs the same checks a first reviewer runs: README, demo link, commit history, BOM, wiring diagrams…',
		'you fix the flags, press re-check, then ship'
	]
} as const;

export const report = {
	// status headlines, keyed by Report['status']
	headlineReady: 'ready to ship!',
	headlineAlmost: 'almost ready to ship',
	headlineNeedsWork: 'needs a bit of work',
	sublineReady: 'no blockers found — sail on, shipper ⛵',
	sublineAlmost: 'a few quick improvements and you’re good to go',
	sublineNeedsWork: 'fix the flags below, then re-check',
	recheck: 're-check',
	editInputs: 'edit inputs',
	back: '← back',
	nextSteps: 'what to do next',
	nextStepsEmpty: 'nothing left here — ship it! ⛵',
	shipButton: (ysws: string) => `ship to ${ysws} →`,
	shipUnavailable:
		'direct shipping from preview isn’t available for this program yet — copy the checklist and ship as usual',
	shipPlaceholder:
		'“ship to ysws” is wired up for programs that expose a submission API. yours isn’t hooked up yet.',
	sections: {
		repo: 'your repo',
		readme: 'readme',
		demo: 'demo & playable link',
		hardware: 'hardware',
		software: 'software',
		hackatime: 'hackatime hours',
		ysws: 'ysws-specific'
	} as Record<string, string>,
	stats: {
		commits: 'commits',
		files: 'files',
		hours: 'hours logged',
		checksPassed: 'checks passed'
	},
	severityLabels: {
		pass: 'pass',
		warn: 'improve',
		fail: 'fix',
		note: 'note'
	} as Record<CheckSeverity, string>,
	hoursBreakdown: (parts: string[]) => parts.join(' · '),
	hoursSourceHackatime: 'hackatime',
	judgedByJev: (vars: { model: string }) => `judged by jev (${vars.model})`,
	judgedByHeuristics: 'judged by heuristics (no ai token set)',
	mappedByLlm: (vars: { model: string }) => `mapped by llm (${vars.model})`,
	checking: 'checking your project…',
	terminal: 'developer terminal',
	debugLogs: 'debug logs',
	terminalEmpty: '(waiting for log lines…)',
	noJsHint: 'the live check view needs javascript enabled',
	stageLabels: {
		fetch: 'fetching the repo',
		repo: 'checking repo basics',
		readme: 'judging the readme',
		demo: 'pinging the demo link',
		build: 'checking build files',
		hackatime: 'checking hackatime hours',
		wrap: 'wrapping up'
	} as Record<string, string>,
	noRepoErrorTitle: 'couldn’t read your repo',
	noRepoErrorHint: 'is it public? check the url. private repos can’t be pre-reviewed.',
	genericErrorTitle: 'something broke while checking',
	genericErrorHint: 'try re-checking in a moment — large or slow hosts occasionally time out'
} as const;

/* ─── individual checks ─────────────────────────────────────────────────
 * t = title shown in the list, d = extra detail shown on the row,
 * fix = actionable advice under failing rows.
 * vars are interpolated by the engine.
 */
export const checks = {
	repo_accessible: {
		t: 'repo is public & readable',
		d: 'anyone should be able to open your code link without logging in',
		fix: 'the repo couldn’t be fetched — make it public, or fix the url'
	},
	multiple_commits: {
		t: 'commit history tells the story',
		d: 'reviewers like seeing the project grow over multiple commits',
		step: 'Commit as you go',
		fix: 'a single squashed commit for many hours of work raises eyebrows — commit as you go next time'
	},
	gitignore_present: {
		t: '.gitignore present',
		d: 'keeps junk out of the repo',
		fix: 'add a .gitignore for your stack (gitignore.io makes one in seconds)'
	},
	root_not_cluttered: {
		t: 'files are organized',
		d: 'not everything dumped in the root folder',
		step: 'Organize files into folders',
		fix: (vars: { rootFiles: number }) =>
			`${vars.rootFiles} files sit in the root — group code into folders (src/, firmware/, cad/, docs/…) so reviewers can find things`
	},
	no_junk_files: {
		t: 'no junk committed',
		d: 'node_modules, .DS_Store, editor folders etc.',
		step: 'Remove committed junk files',
		fix: (vars: { files: string }) =>
			`remove these committed files and ignore them going forward: ${vars.files}`
	},
	no_secrets: {
		t: 'no secrets committed',
		d: 'api keys & .env files should stay out of git',
		step: 'Remove committed secrets & rotate keys',
		fix: (vars: { files: string }) =>
			`these look like secrets: ${vars.files} — remove them, rotate any leaked keys, and add them to .gitignore`
	},
	readme_present: {
		t: 'README exists',
		d: 'the first thing every reviewer opens',
		step: 'Create a README',
		fix: 'add a README.md: what is this, how to set it up, how to run/play/build it'
	},
	readme_boilerplate: {
		t: 'README is about your project, not the template',
		d: 'framework starter text doesn’t tell a reviewer anything',
		step: 'Rewrite the template README',
		fix: 'this looks like unedited framework boilerplate (sv / create-react-app / next…) — replace it with what YOUR project does, why, and how to run it'
	},
	readme_has_description: {
		t: 'README explains what the project is',
		d: 'a couple of real sentences, not just a title',
		step: 'Describe the project in the README',
		fix: 'add 2-3 sentences near the top: what it does, who it’s for, what makes it cool'
	},
	readme_has_setup: {
		t: 'README has setup / run instructions',
		d: '“how do I experience this?” should be answerable in under 2 minutes',
		step: 'Write setup / run instructions',
		fix: 'add a “how to run” (or “how to build”) section with copy-pasteable steps'
	},
	readme_has_media: {
		t: 'README has images',
		d: 'screenshots or photos of the thing working',
		step: 'Add images to the README',
		fix: 'drop a screenshot (or a photo, for hardware) into the README — reviewers love proof'
	},
	demo_provided: {
		t: 'playable / demo link provided',
		d: 'a shipped project should be experienceable by anyone',
		step: 'Add a playable / demo link',
		fix: 'host your project (vercel, nest, itch.io…) or — hardware only — record a quick demo video, then add the link'
	},
	demo_is_not_repo: {
		t: 'demo link isn’t just the repo again',
		d: 'a playable link, not the code page',
		step: 'Point the demo link at something runnable',
		fix: 'point the demo link at something runnable: a hosted app, a release build, or a real demo video'
	},
	demo_reachable: {
		t: 'demo link loads',
		d: 'checked with an actual request',
		step: 'Make sure the demo link loads',
		fix: 'the demo url didn’t load for us — check it in an incognito window (no login walls!)'
	},
	demo_host_allowed: {
		t: 'demo host is reviewer-friendly',
		d: 'no 30-second cold starts, no google drive videos',
		step: 'Move the demo to a reviewer-friendly host',
		fix: 'streamlit/render cold-start too slowly and drive links are clunky — use vercel/nest/railway for apps, youtube/vimeo for videos'
	},
	hw_bom: {
		t: 'bill of materials present',
		d: 'a BOM file (BOM.csv / bom.md / …) in the repo',
		step: 'Add a bill of materials',
		fix: 'add a BOM listing every part used — with specific part names (“Seeed XIAO RP2040”, not “microcontroller”)'
	},
	hw_schematic: {
		t: 'schematics / pcb files present',
		d: '.kicad_sch / .kicad_pcb / .sch / .brd',
		step: 'Commit schematic / PCB project files',
		fix: 'commit your pcb project files (for kicad: .kicad_pro, .kicad_sch and .kicad_pcb) — not just the gerbers'
	},
	hw_wiring_diagram: {
		t: 'wiring diagram present',
		d: 'if there’s no pcb, show how things connect',
		step: 'Add a wiring diagram',
		fix: 'add a wiring diagram image (a clear photo or fritzing sketch is fine) to the repo'
	},
	hw_cad_modifiable: {
		t: '3D models in a modifiable format',
		d: '.step / .f3d etc. — .stl alone isn’t enough',
		step: 'Commit modifiable CAD files',
		fix: (vars: { stlOnly: string }) =>
			`found only mesh files (${vars.stlOnly}) — also commit the source cad (.step, .stp, .f3d, .fcstd) so others can modify it`
	},
	hw_firmware: {
		t: 'firmware included',
		d: 'code for the microcontroller, if your project has one',
		step: 'Add the firmware',
		fix: 'commit the firmware (even basic/untested is ok) so the project is reproducible'
	},
	hw_journal: {
		t: 'journal / devlog present',
		d: 'this ysws asks for a JOURNAL.md-style build log',
		step: 'Start a build journal',
		fix: 'add JOURNAL.md with dated entries — and photos! — showing how the project came together'
	},
	hk_hours_logged: {
		t: 'hours logged on hackatime',
		d: 'time-tracking helps reviewers trust hour claims',
		step: 'Log more hours on hackatime',
		fix: (vars: { logged: string; needed: string }) =>
			`${vars.logged} logged so far, this program expects ~${vars.needed}+ — keep coding with hackatime tracking on`
	},
	hk_projects_selected: {
		t: 'hackatime projects linked',
		d: 'select the project(s) this repo belongs to',
		step: 'Link your hackatime projects',
		fix: 'connect hackatime on the home page and pick the project(s) you tracked this under'
	},
	type_mismatch: {
		t: 'type might be mis-selected',
		d: 'you picked hardware/software but the repo looks like the other',
		fix: 'switch the hardware/software picker on the home form — or double-check what you’re submitting'
	},
	sub_desktop_release: {
		t: 'desktop app: downloadable build',
		d: 'reviewers need an installer/executable, not just source',
		step: 'Publish an installable desktop build',
		fix: 'cut a release with .exe/.msi/.dmg/.appimage/.deb binaries — or a store/homebrew/apt link in the README'
	},
	sub_game_release: {
		t: 'game: playable build or itch link',
		d: 'source code alone isn’t playable',
		step: 'Publish a playable build',
		fix: 'host a web build on itch.io (play-in-browser) or ship builds via releases — for web games make sure the demo link goes to the game, not the repo'
	},
	sub_cli_pkg: {
		t: 'cli: installable from somewhere',
		d: 'npm/pypi/crates/etc. or a binary release',
		step: 'Publish the CLI',
		fix: 'publish to a package host (npm, pypi, homebrew…) and link it in the README, or attach binaries to a release'
	},
	sub_library_pkg: {
		t: 'library: package host listing',
		d: 'libraries ship as packages, with usage docs',
		step: 'Publish the package + document usage',
		fix: 'publish to npm/pypi/crates and link it in the README; the README should also cover the main api surface'
	},
	sub_extension_store: {
		t: 'extension: browser store listing',
		d: 'chrome / firefox add-on stores',
		step: 'Publish to a browser extension store',
		fix: 'link the chrome web store / firefox addons listing — if it’s still in review, a release zip with the extension files + proof of submission works temporarily'
	},
	sub_bot_link: {
		t: 'bot: invite link + test server',
		d: 'reviewers must be able to see it run',
		step: 'Add invite + test-server links',
		fix: 'link a scoped oauth invite and a public test server/channel where the bot is live (or detailed self-host instructions if it genuinely can’t run yet)'
	},
	sub_mobile_dist: {
		t: 'mobile app: installable build',
		d: 'store release, testflight, or sideloadable build',
		step: 'Publish an installable build',
		fix: 'play store / app store / testflight link, or a signed apk/ipa with sideload instructions in the README'
	}
} as const;

export type CheckId = keyof typeof checks;

/** human-readable durations, e.g. "12h 30m" — used by a few check messages */
export function hoursText(seconds: number): string {
	const h = Math.floor(seconds / 3600);
	const m = Math.round((seconds % 3600) / 60);
	return h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}
