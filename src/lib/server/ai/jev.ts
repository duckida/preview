/**
 * jev (TypeSafe "system one" classifier) — judges README quality.
 *
 * two backends, first configured one wins:
 *   1. jev-free endpoint via OPENCODE_API_TOKEN (https://opencode.ai/…, model jev-1.13-free)
 *   2. hack club ai proxy via HACKCLUB_AI_KEY (https://ai.hackclub.com)
 * returns null when nothing is configured or a call fails; callers fall back
 * to heuristics.
 */
import { env } from '$env/dynamic/private';

export interface JevReadmeVerdict {
	/** probability (0-1) the README explains what the project is */
	describesProject: number;
	/** probability (0-1) the README has setup/run/build/usage instructions */
	hasSetupSteps: number;
	/** probability (0-1) the README carries all details a reviewer needs */
	hasRequiredDetails: number;
	/** which backend answered, for display/logging */
	provider: 'opencode' | 'hackclub';
	model: string;
}

const MAX_README_CHARS = 24_000;

interface Backend {
	endpoint: string;
	headers: Record<string, string>;
	model?: string;
	label: 'opencode' | 'hackclub';
}

function backends(): Backend[] {
	const opencodeToken = env.OPENCODE_API_KEY ?? env.OPENCODE_API_TOKEN;
	const opencode: Backend | null = opencodeToken
		? {
				endpoint: env.JEV_BASE_URL || 'https://opencode.ai/inference/systemone/v1/systemone',
				headers: {
					authorization: `Bearer ${opencodeToken}`,
					'content-type': 'application/json'
				},
				model: env.JEV_MODEL || 'jev-1.13-free',
				label: 'opencode'
			}
		: null;
	const hackclub: Backend | null = env.HACKCLUB_AI_KEY
		? {
				endpoint: 'https://ai.hackclub.com/proxy/v1/jev/systemone',
				headers: { authorization: `Bearer ${env.HACKCLUB_AI_KEY}`, 'content-type': 'application/json' },
				model: 'jev-latest',
				label: 'hackclub'
			}
		: null;

	// explicit pick via JEV_PROVIDER=opencode|hackclub; default: try both, opencode first
	switch ((env.JEV_PROVIDER || '').toLowerCase()) {
		case 'opencode':
			return opencode ? [opencode] : [];
		case 'hackclub':
			return hackclub ? [hackclub] : [];
		default:
			return [opencode, hackclub].filter((b) => b !== null);
	}
}

export async function jevReadme(readmeText: string): Promise<JevReadmeVerdict | null> {
	const body = {
		state: readmeText.slice(0, MAX_README_CHARS),
		questions: {
			describes_project: {
				type: 'noul',
				instructions:
					'Does this README describe what THIS specific project does and what it is for? Answer no for generic framework/scaffolding boilerplate (e.g. "Everything you need to build a Svelte project", create-react-app templates, default Vite/Next starter text) that could describe any project.',
				criteria: {
					true: 'Specific, project-unique description present',
					false: 'Missing, vague, or generic template boilerplate'
				}
			},
			has_setup: {
				type: 'noul',
				instructions:
					'Does this README tell the reader how to set up, run, build, play, or use THIS project (install commands, steps, wiring/assembly instructions, a link to where it runs)? Ignore generic package-manager boilerplate that does not pertain to this project specifically.',
				criteria: {
					true: 'Actionable, project-specific instructions present',
					false: 'Missing or generic template text'
				}
			},
			has_required_details: {
				type: 'noul',
				instructions:
					'Does this README give a reviewer everything they need about THIS specific project: what it is and what it does, AND how to experience it (run/play/build/assemble — whichever fits the project)? Answer no for generic framework/scaffold boilerplate text, or if substantial parts are missing.',
				criteria: {
					true: 'Complete, project-specific documentation',
					false: 'Missing required details, or just generic template text'
				}
			}
		}
	};

	for (const backend of backends()) {
		try {
			const res = await fetch(backend.endpoint, {
				method: 'POST',
				headers: backend.headers,
				body: JSON.stringify(backend.model ? { model: backend.model, ...body } : body),
				signal: AbortSignal.timeout(10_000)
			});
			if (!res.ok) {
				console.error(`[jev] ${backend.endpoint} → HTTP ${res.status}`);
				continue;
			}
			const json = await res.json();
			const describes = json?.answers?.describes_project?.noul;
			const setup = json?.answers?.has_setup?.noul;
			const detailed = json?.answers?.has_required_details?.noul;
			if (typeof describes !== 'number' || typeof setup !== 'number' || typeof detailed !== 'number')
				continue;
			const model = typeof json?.model === 'string' ? json.model : (backend.model ?? 'unknown');
			console.log(
				`[jev] ok (${backend.label}, ${model}) describes=${describes.toFixed(2)} setup=${setup.toFixed(2)} detailed=${detailed.toFixed(2)}`
			);
			return {
				describesProject: describes,
				hasSetupSteps: setup,
				hasRequiredDetails: detailed,
				provider: backend.label,
				model
			};
		} catch (err) {
			console.error(`[jev] ${backend.endpoint} →`, String(err));
		}
	}
	return null;
}

/* ── project subtype classification ────────────────────────────────── */

export type SubtypeId =
	| 'hardware-pcb'
	| 'hardware-handwired'
	| 'hardware-3d-print'
	| 'web-app'
	| 'desktop-app'
	| 'cli-tool'
	| 'library'
	| 'browser-extension'
	| 'chat-bot'
	| 'mobile-app'
	| 'game'
	| 'other';

export const SUBTYPE_LABELS: Record<SubtypeId, string> = {
	'hardware-pcb': 'pcb project',
	'hardware-handwired': 'hand-wired electronics',
	'hardware-3d-print': '3d-print / cad project',
	'web-app': 'web app / site',
	'desktop-app': 'desktop app',
	'cli-tool': 'cli tool',
	library: 'library / package',
	'browser-extension': 'browser extension',
	'chat-bot': 'chat bot (discord/slack/telegram)',
	'mobile-app': 'mobile app',
	game: 'game',
	other: 'unclear / mixed'
};

const SUBTYPE_INSTRUCTIONS: Record<SubtypeId, string> = {
	'hardware-pcb':
		'physical electronics with a designed pcb: kicad (.kicad_pcb/.kicad_sch), easyeda (.epro), eagle (.sch/.brd), altium (.pcbdoc) — or at minimum gerber fabrication exports (.gbr/.gtl/.drl)',
	'hardware-handwired':
		'physical electronics built by hand-wiring components (firmware + wiring photos/diagrams, no pcb layout files)',
	'hardware-3d-print':
		'physical project centered on 3d-printed/cad parts — meshes (.stl/.3mf) dominate and there is no pcb layout and little or no electronics',
	'web-app': 'website or web app (svelte/react/html+js, deployed urls, vercel/netlify configs)',
	'desktop-app': 'installable desktop program (electron/tauri/native builds, .exe/.dmg/appimage targets)',
	'cli-tool': 'command-line tool run from a terminal (bin entries, cobra/clap/commander, man pages)',
	library: 'reusable library/sdk intended to be imported or installed as a dependency by others',
	'browser-extension': 'browser extension (manifest.json with manifest_version, content/background scripts, webextensions)',
	'chat-bot': 'discord/slack/telegram bot (bot tokens, gateway/api client libs, slash commands)',
	'mobile-app': 'ios/android app (xcode projects, gradle android modules, expo/react-native/flutter)',
	game: 'a video game (game engines, godot/unity/bevy/love, pkm roms, itch.io presentation)',
	other: 'none of the above is clearly the best fit'
};

export interface JevSubtypeVerdict {
	subtype: SubtypeId;
	confidence: number;
	provider: 'opencode' | 'hackclub';
	model: string;
}

/**
 * classify the repo from a compact structural summary (top-level entries,
 * extension histogram, notable filenames) — one jev `choice` question.
 */
export async function jevSubtype(state: Record<string, unknown>): Promise<JevSubtypeVerdict | null> {
	const body = {
		state,
		questions: {
			subtype: {
				type: 'choice',
				instructions:
					'Given this structural summary of a git repository (top-level entries, file-extension counts, notable files), what kind of project is it most likely?',
				criteria: SUBTYPE_INSTRUCTIONS
			}
		}
	};

	for (const backend of backends()) {
		try {
			const res = await fetch(backend.endpoint, {
				method: 'POST',
				headers: backend.headers,
				body: JSON.stringify(backend.model ? { model: backend.model, ...body } : body),
				signal: AbortSignal.timeout(10_000)
			});
			if (!res.ok) {
				console.error(`[jev:subtype] ${backend.endpoint} → HTTP ${res.status}`);
				continue;
			}
			const json = await res.json();
			const pick = json?.answers?.subtype?.choice;
			if (typeof pick !== 'string' || !(pick in SUBTYPE_LABELS)) continue;
			const confidence = typeof json?.answers?.subtype?.confidence === 'number' ? json.answers.subtype.confidence : 0.5;
			const model = typeof json?.model === 'string' ? json.model : (backend.model ?? 'unknown');
			console.log(`[jev:subtype] ok (${backend.label}, ${model}) → ${pick} @${confidence.toFixed(2)}`);
			return { subtype: pick as SubtypeId, confidence, provider: backend.label, model };
		} catch (err) {
			console.error(`[jev:subtype] ${backend.endpoint} →`, String(err));
		}
	}
	return null;
}
