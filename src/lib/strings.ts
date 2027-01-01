import type { CheckSeverity } from '$lib/types';

/**
 * ─────────────────────────────────────────────────────────────────────────
 *  ALL USER-FACING STRINGS LIVE IN THIS ONE FILE.
 *  Editing copy? You only ever need to touch this file.
 * ─────────────────────────────────────────────────────────────────────────
 */

export const app = {
	name: 'preview'
} as const;

export const nav = {
	newCheck: 'new check',
	integrate: 'integrate'
} as const;

export const footer = {
	tagline: 'pre-review for hack club shippers',
	madeWith: 'made with 💖 by',
	author: 'nirvaan',
	authorUrl: 'https://hackclub.slack.com/team/U0AF7QR9J77',
	buildLabel: 'build',
	buildUrl: 'https://github.com/duckida/preview'
} as const;

export const home = {
	heroTitle: 'preview',
	heroTagLead: 'pre review',
	heroTag: 'for hack club projects',
	steps: ['add your project details', 'get a personalized checklist'],
	repoLabel: 'Code repo URL',
	repoPlaceholder: 'Enter git link here...',
	repoHint: 'github, gitlab, bitbucket, codeberg, gitea, hc git… any public git host',
	demoLabel: 'Demo URL',
	demoPlaceholder: 'Enter demo link here...',
	demoHint: 'playable link, released build, or demo video (hardware)',
	typeHardware: 'hardware',
	typeSoftware: 'software',
	hackatimeLabel: 'Select hackatime project(s) (optional)',
	hackatimeConnect: 'connect hackatime',
	hackatimeDisconnect: 'disconnect',
	hackatimeNotConfigured:
		'hackatime login isn’t configured, please contact @nirvaannn',
	hackatimeProjectsNone: 'no hackatime projects found on your account yet',
	hackatimeSelected: (n: number) => (n === 1 ? '1 project selected' : `${n} projects selected`),
	hackatimeOptional: 'optional — link hackatime to check your logged hours:',
	submit: 'GO!',
	integratePrompt: 'Running a YSWS program?',
	integrateLink: 'Integrate preview',
	integrateSuffix: ' into your platform!'
} as const;

/* ─── /integrate — for YSWS organizers embedding the checklist ─── */
export const integrate = {
	titleLead: 'integrate preview into',
	titleAccent: 'your programs',
	tag: 'give participants the checklist a first-pass reviewer would give them — right inside your own submission flow.',
	steps: [
		{ title: 'your YSWS submission flow', d: 'participants fill in their repo & demo links as usual' },
		{ title: 'embed preview’s checklist (or use the API)', d: 'drop in the iframe — the checklist runs live for each project' },
		{ title: 'better participant & reviewer experience!', d: 'fewer fix-request round trips on both sides' }
	],
	ctaEmbed: 'embed into my flow',
	ctaApi: 'integrate using the api',
	embedTitle: 'embed into your flow',
	apiTitle: 'integrate using the api',
	apiBadge: 'coming soon',
	apiBody: 'a JSON api for running the same checks from your own backend is on the way.',
	apiContactBefore: 'want it sooner, or have program rules/guidelines to build in? message',
	apiContactOr: 'or ask in',
	copyUrlLabel: 'click to copy your embed url.',
	copyUrlCopied: 'copied!',
	embedUrlPlaceholder: 'https://preview.dino.icu/embed?repo=REPO_URL&demo=DEMO_URL&type=TYPE',
	notes: [
		'Fill in REPO_URL with their Git repo',
		'Fill in DEMO_URL with their demo link',
		'Fill in TYPE with `hardware` or `software`'
	],
	customNote: {
		before: 'Want custom UI or program rules/guidelines? Message',
		user: '@nirvaannn',
		userUrl: 'https://hackclub.slack.com/team/U0AF7QR9J77',
		or: 'or ask in',
		channel: '#preview',
		channelUrl: 'https://app.slack.com/client/E09V59WQY1E/C0D020MQJ1Z'
	},
	iframeTitle: 'iframe snippet',
	iframeNote: 'or use an iframe directly:',
	exampleLabel: 'a live example — it runs the real checklist:',
	exampleUrl:
		'/embed?repo=https://github.com/duckida/hcai-chat&demo=https://ai.nirvaan.hackclub.app/&type=software',
	platformShotAlt: 'example of a YSWS submission platform'
} as const;

/* ─── /embed — the iframe-friendly checklist page ─── */
export const embed = {
	missingRepo: 'missing a repo url — this page is meant to be embedded with ?repo=…&demo=…&type=…',
	openFull: 'open the full report ↗'
} as const;

export const report = {
	// status headlines, keyed by Report['status']
	headlineReady: 'ready to ship!',
	headlineAlmost: 'almost ready to ship',
	headlineNeedsWork: 'needs a bit of work',
	sublineReady: 'go for it!',
	sublineAlmost: 'a few quick improvements and you’re good to go',
	sublineNeedsWork: 'fix the flags then re-check',
	recheck: 're-check',
	editInputs: 'edit details',
	back: '← back',
	nextSteps: 'what to do next',
	/** always the last item on the list, whatever the report status */
	shipStep: 'ship it',
	/** leads the bullet points shown under `shipStep` */
	shipNotesIntro: 'don’t forget:',
	/** human-written bullet points shown under `shipStep`. edit freely! */
  shipNotes: [
    "add a screenshot / image (not logo) as your project image",
    "make sure your readme isn't ai generated",
    "declare all ai use honestly (most ysws only accept 30% ai)",
    "ensure your full name is set at auth.hackclub.com",
    "make sure your demo works (try in incognito tab too)",
	] as string[],
	shipButton: (ysws: string) => `ship to ${ysws} →`,
	shipPlaceholder:
		'“ship to ysws” is wired up for programs that expose a submission API. yours isn’t hooked up yet.',
	sections: {
		repo: 'your repo',
		readme: 'readme',
		demo: 'demo/playable link',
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
	/** section titles in the compact embed layout */
	embedFixesTitle: 'to fix',
	embedPassesTitle: 'passing',
	severityLabels: {
		pass: 'pass',
		warn: 'improve',
		fail: 'fix',
		note: 'tip'
	} as Record<CheckSeverity, string>,
	hoursSourceHackatime: 'hackatime',
	judgedByLlm: 'judged by llm',
	judgedByJev: 'judged by jev',
	judgedByHeuristics: 'judged by heuristics',
	/** leads the bullet list of everything the llm found missing from the README */
	readmeMissingIntro: 'add these to the README:',
	mappedByLlm: 'mapped by llm',
	checking: 'checking your project…',
	terminal: 'debug logs',
	debugLogs: 'debug logs',
	terminalEmpty: '(waiting for log…)',
	inspectWaiting: 'fetching your README…',
	inspectMissing: 'no README found in this repo',
	noJsHint: 'please enable javascript!',
	stageLabels: {
		fetch: 'fetching your repo',
		ai: 'mapping file tree',
		repo: 'checking repo basics',
		readme: 'judging the readme',
		demo: 'testing the demo link',
		build: 'checking build files',
		hackatime: 'scanning hackatime hours',
		wrap: 'wrapping up'
	} as Record<string, string>,
	noRepoErrorTitle: 'couldn’t read your repo',
	noRepoErrorHint: 'is it public? check the url; private repos can’t be shipped.'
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
		fix: `make sure your repo URL is correct, and that it's public!`
	},
	multiple_commits: {
		t: 'commited often',
		d: 'reviewers like seeing the project grow over multiple commits',
		step: 'in the future, commit as you go',
		fix: 'try and commit as you finish different stages of the project, so reviewers can see your journey'
	},
	gitignore_present: {
		t: '.gitignore present',
		d: 'keeps junk out of the repo',
		fix: 'add a .gitignore for your stack'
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
		d: 'node_modules, .DS_Store, etc.',
		step: 'Remove committed junk files',
		fix: (vars: { files: string }) =>
			`remove these committed files and gitignore them going forward: ${vars.files}`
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
		fix: 'add a README.md that explains what your project is, how it works, setup details, & how to run/play/build it'
	},
	readme_detailed: {
		t: 'README has all the required details',
		d: 'this should include what it is, how it works, setup/build instructions & images!',
		step: 'Fill in the missing README details',
		fix: 'add to the readme what the project is, features, how it works, how to run/build/play it, plus images!'
	},
	readme_has_image: {
		t: 'README has an image',
		d: 'a screenshot or photo of the actual project (badges & logos don’t count)',
		step: 'Add a screenshot / photo to the README',
		fix: 'embed a screenshot or photo of the project in the README (e.g. ![screenshot](screenshot.png)) — a wall of text won’t show reviewers what you built'
	},
	demo_provided: {
		t: 'playable / demo link provided',
		d: 'a shipped project should be experienceable by anyone',
		step: 'Add a playable / demo link',
		// wording depends on what the project is (type + jev's subtype)
		fix: (vars: { type: string; subtype: string | null }) => {
			const bySubtype: Record<string, string> = {
				'web-app': 'deploy it (vercel, hack club nest, github pages etc.) and add the public url',
				'desktop-app':
					'make a github release with a build per os and link the release, or link a store/homebrew page',
				'cli-tool':
					'make a github release with a compiled binary for each os and link the release',
				'library':
					'publish to npm/pypi/crates, or use a github release',
				'browser-extension': 'link the release zip or web store page',
				'chat-bot': 'link to a slack channel with the bot active',
				'mobile-app':
					'link the play / app store listing, apk release, or (ios only) a demo video',
				'game': 'host a web build on itch.io or attach builds to a github release, then add the link'
			};
			if (vars.type === 'hardware' || vars.subtype?.startsWith('hardware-'))
				return 'record a demo video of your project working, host it on the hack club cdn (or youtube), then add the link';
			return (
				bySubtype[vars.subtype ?? ''] ??
				'host your project (vercel, hack club nest, github pages, itch.io…) or attach a build to a github release, then add the link'
			);
		}
	},
	demo_is_not_repo: {
		t: `demo link isn't the repo`,
		d: 'a playable link, not the code page',
		step: 'Point the demo link at something runnable',
		fix: 'point the demo link at something runnable: a hosted app, a release build, or a real demo video'
	},
	demo_reachable: {
		t: 'demo link loads',
		d: 'checked with an actual request',
		step: 'Make sure the demo link loads',
		fix: 'the demo url didn’t load for us — check it (maybe in an incognito window)'
	},
	demo_host_allowed: {
		t: 'demo host is reviewer-friendly',
		d: 'stays up indefinitely, no login, no cold starts',
		step: 'Move the demo to a reviewer-friendly host',
		fix: 'use vercel/nest for web apps, hack club cdn for videos',
		why: {
			local: {
				d: 'this is a localhost link — it only works on your machine',
				fix: 'deploy it somewhere public (vercel, hack club nest, github pages, netlify, itch.io…) and paste that url. localhost only works while your computer is on'
			},
			tunnel: {
				d: 'tunnel links (ngrok, bore, cloudflare tunnel…) die when your laptop sleeps',
				fix: 'deploy it somewhere that stays up (vercel, hack club nest, github pages, netlify, itch.io…) instead of tunneling to your machine'
			},
			vercel: {
				d: 'that’s the vercel dashboard link, not the deployed site',
				fix: 'open your project in vercel, hit “visit”, and paste the public *.vercel.app url'
			},
			drive: {
				d: 'google drive links get throttled, warned about, or revoked',
				fix: 'move the video to a real host (youtube, vimeo, or the hack club cdn) or the build to a github release'
			},
			slow: {
				d: 'this host cold-starts for ~30 seconds — reviewers may think it’s broken',
				fix: 'if you can, host somewhere without a cold start (vercel, hack club nest); otherwise mention the wait in your README'
			},
			video: {
				d: 'video demos aren’t accepted as the playable link for software projects',
				fix: 'ship something people can actually open: a deployed url (vercel/nest/github pages), a github release build, or an itch.io page'
			}
		}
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
	hw_gerbers: {
		t: 'gerber exports present',
		d: 'the fabrication files a pcb house needs (.gbr / .drl)',
		step: 'Export gerbers from your pcb tool',
		fix: 'export gerbers + drill files from your pcb tool next to the project files so the board can be manufactured as-is'
	},
	hw_schematic_viewable: {
		t: 'schematic viewable without cad software',
		d: 'optional: an exported schematic pdf/image, or a kicanvas link in the README',
		step: 'Make the schematic viewable in a browser',
		fix: 'either export your schematic as a pdf/png into the repo, or add a kicanvas link to the README (https://kicanvas.org/?github=you/repo/blob/main/path/to/file.kicad_sch) so reviewers can open it in the browser',
		kicanvas: 'opens in the browser through your kicanvas link'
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
	hw_journal_recordings: {
		t: 'journal links your lapse recordings',
		d: 'this program tracks hours through lapse, linked from JOURNAL.md',
		step: 'Add lapse recording links to the journal',
		fix: 'add your lapse.hackclub.com recording links to JOURNAL.md — screen recordings are how your hours get verified, so keep one per work session'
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
		fix: 'cut a github release with a zipped build per os (.exe + dlls, .dmg/.app, .appimage/.deb) — or link a store/homebrew page in the README. google drive & random file hosts get rejected'
	},
	sub_desktop_run_notes: {
		t: 'desktop app: requirements & first-run steps documented',
		d: 'which os/arch the build is for, and how to get past smartScreen / gatekeeper',
		step: 'Document system requirements and first-run steps',
		fix: 'in the README: list the os + arch each build was tested on and its requirements, and how to open it the first time (windows: “more info → run anyway” for smartScreen; mac: right-click → open)'
	},
	sub_game_release: {
		t: 'game: playable build or hosted link',
		d: 'source code alone isn’t playable',
		step: 'Publish a playable build',
		fix: 'for a web game, paste the hosted game url (not the repo) as the demo link — itch.io, vercel, or your own domain all work. otherwise ship builds via github releases. google drive & random file hosts get rejected'
	},
	sub_cli_pkg: {
		t: 'cli: compiled binary on a release page',
		d: 'a github release with a built binary for each os',
		step: 'Attach compiled binaries to a github release',
		fix: 'cut a github release and attach the compiled binary for each os (e.g. mycli-win64.exe, mycli-linux-amd64, mycli-macos-arm64) — or point the README at the releases page'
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
		t: 'android app: installable build',
		d: 'an apk on a github release, or a store listing',
		step: 'Publish an installable build',
		fix: 'upload a release apk to a github release (a debug signature is fine) or link the play store listing. also note the minSdk, the permissions the app asks for, and that “install from unknown sources” must be allowed. google drive apks get rejected'
	},
	sub_ios_demo_video: {
		t: 'ios app: demo video in the README',
		d: 'reviewers can’t install unsigned builds, so the video is how they see it',
		step: 'Record a demo video and link it in the README',
		fix: 'record a screen capture of the app running, host it (youtube, vimeo…) and embed or link it in the README — also make sure the repo has the full xcode project so it can be run in the simulator'
	},
	sub_python_binary: {
		t: 'python: compiled binary on a release page',
		d: 'reviewers won’t install python or pip your dependencies',
		step: 'Ship a compiled binary (PyInstaller etc.)',
		fix: 'build with pyinstaller (or nuitka, py2app, cx_Freeze…) on each os you support and upload the zips to a github release — a raw .py file is an automatic rejection. if it’s a web app, it belongs on a host like vercel instead'
	}
} as const;

/* ─── extra detail for rows whose wording depends on what was found ─── */
export const checkNotes = {
	hw_wiring_handwired: {
		d: 'hand-wired build — this takes the place of a schematic, so reviewers need it',
		fix: 'add a wiring diagram image (a clear photo of the wiring or a fritzing sketch is fine) to the repo'
	},
	secrets_only_defaults: {
		d: 'the committed env file(s) only hold defaults / placeholders — still nicer to ship a .env.example instead'
	},
	secrets_unread: {
		d: 'couldn’t read some of these files to check their contents'
	},
	sub_cli_pkg_only: {
		d: 'found a package host listing, but no compiled binary on a release',
		fix: 'also cut a github release with a compiled binary per os and link it in the README'
	},
	sub_mobile_dist_none: {
		d: 'the latest release has no apk attached',
		fix: 'attach the release apk to a github release (a debug signature is fine)'
	},
	sub_python_binary_none: {
		d: 'the latest release has no compiled binary attached',
		fix: 'attach the pyinstaller build for each os to the release'
	},
	sub_python_binary_packager: {
		d: 'packager config found in the repo'
	},
	sub_game_hosted: {
		d: 'the demo link is a hosted, playable web build'
	},
	sub_release_unchecked: {
		d: 'couldn’t check releases automatically — make sure a compiled binary is attached to a github release'
	}
} as const;

export type CheckId = keyof typeof checks;

/** human-readable durations, e.g. "12h 30m" — used by a few check messages */
export function hoursText(seconds: number): string {
	const h = Math.floor(seconds / 3600);
	const m = Math.round((seconds % 3600) / 60);
	return h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}
