/**
 * unified README judge: prefers the llm (deepseek via hack club ai by
 * default), falls back to jev nouls, else null (→ regex heuristics).
 * shape mirrors jev's verdict so the engine doesn't care which ran.
 */
import { jevReadme } from './jev';
import { llmChatJson, llmModel } from './llm';
import { prunedPathList } from './manifest';
import type { ProjectType, RepoSnapshot } from '$lib/types';

export interface ReadmeJudgeVerdict {
	/** 0-1, README explains what this specific project is */
	describesProject: number;
	/** 0-1, README says how to set up / run / build / use this project */
	hasSetupSteps: number;
	/** 0-1, README carries all details a reviewer needs */
	hasRequiredDetails: number;
	/** what the llm says is missing, per aspect (llm only; empty otherwise) */
	missing: {
		description: string[];
		setup: string[];
			other: string[];
	};
	engine: 'llm' | 'jev';
	model: string;
}

const MAX_README_CHARS = 24_000;

const SYSTEM = `You evaluate a project's README for a pre-review tool. Reply with ONLY a JSON object:
{"describes_project": boolean, "has_setup": boolean, "has_required_details": boolean, "missing_description": string[], "missing_setup": string[], "missing_other": string[]}

Definitions:
- describes_project: true if the README explains what THIS specific project is and does. A generic framework/scaffold template readme ("everything you need to build a svelte project", create-react-app starters, etc.) is false.
- has_setup: true if the README tells the reader how to set up, run, build, play, or use THIS specific project (copy-pasteable steps, or a link to a hosted instance). Generic package-manager boilerplate template commands do not count. For hardware projects, basic build/assembly instructions count (a short overview is enough — detailed soldering or PCB-ordering steps are not required); a link to such instructions elsewhere in the repo (e.g. docs/build.md) also counts. A clear link to such instructions elsewhere in the repo (e.g. JOURNAL.md, docs/build.md) also counts.
- has_required_details: true when the README *together with the repo files listed below* gives a reviewer everything they need. The basics reviewers look for in every README are:
  1. a real description of what the project is and does (describes_project);
  2. 1-2 screenshots or photos of it running, shown in the README;
  3. the tech stack: languages, frameworks, hardware and tools it is built with;
  4. the motivation: why the author built it, what problem it solves for them;
  5. a short "how it works" section explaining the design or internals at a high level;
  6. how to run / build / play / use it (has_setup) — for hardware, basic build instructions are enough, see below.
  Mark false if ANY of these six is missing. The README may legitimately point at repo files (BOM.csv, gerbers, JOURNAL.md, docs/) instead of duplicating their contents — that counts as covered. Only mark false when information is genuinely absent from both.
Never required (do not list these as missing, and do not let their absence make any answer false): a license or license section. For HARDWARE projects, basic 6 means only BASIC build instructions: a short overview of how the board/project is put together is enough. Detailed manufacturing steps — how to order the PCB, how to solder, step-by-step assembly — are not required, so never list those as missing; if basic build instructions are absent, list exactly that ("basic build instructions"). A kicanvas.org link or the design files themselves are enough to show the schematic.
- missing_description: short phrases naming exactly what's missing about explaining the project, phrased as the thing to add (empty array if nothing), e.g. ["a couple of sentences on what it does", "who it's for"]. Empty if describes_project is true.
- missing_setup: short phrases naming exactly what's missing about setup/run/build/usage instructions, phrased as the thing to add (empty array if nothing), e.g. ["a 'how to build' section", "dependency install steps", "a link to the hosted demo"]. Empty if has_setup is true.
- missing_other: every missing item from basics 2-5 above, phrased as the thing to add, followed by anything else a reviewer needs that is absent from both the README and the repo (empty array if nothing). e.g. ["the tech stack", "why you built it", "a 'how it works' section", "1-2 screenshots", "wiring notes"]. Never include a license, or the not-required items listed under has_required_details. Do not list things that are covered by repo files the README points to.

Firmware is optional for hardware projects: never list firmware source code, firmware flashing steps, or "how to flash" sections as missing. Only setup/build/assembly/usage docs, media, and repo-level basics (BOM, license, …) can be missing.`;

/** pull up to 4 short string phrases out of an llm array field */
function phraseList(v: unknown): string[] {
	return Array.isArray(v)
		? v
				.filter((m): m is string => typeof m === 'string')
				.map((m) => m.trim())
				.filter(Boolean)
				.slice(0, 4)
		: [];
}

const NO_MISSING = { description: [] as string[], setup: [] as string[], other: [] as string[] };

export async function judgeReadme(
	snapshot: RepoSnapshot,
	type: ProjectType
): Promise<ReadmeJudgeVerdict | null> {
	const readmeText = snapshot.readme!.text;
	const clipped = readmeText.slice(0, MAX_README_CHARS);
	const treeSummary = prunedPathList(snapshot).slice(0, 300).join('\n');

	// 1. llm
	const parsed = await llmChatJson(
		SYSTEM,
		`Project type: ${type}\n\nREADME:\n\`\`\`markdown\n${clipped}\n\`\`\`\n\nFiles in the same repository (for context on what exists outside the README):\n\`\`\`\n${treeSummary}\n\`\`\``
	);
	if (parsed && typeof parsed === 'object') {
		const num = (v: unknown): number | null =>
			typeof v === 'number' ? Math.max(0, Math.min(1, v)) : v === true ? 1 : v === false ? 0 : null;
		const describes = num(parsed.describes_project);
		const setup = num(parsed.has_setup);
		const detailed = num(parsed.has_required_details);
		if (describes !== null && setup !== null && detailed !== null) {
			return {
				describesProject: describes,
				hasSetupSteps: setup,
				hasRequiredDetails: detailed,
				missing: {
					description: phraseList(parsed.missing_description),
					setup: phraseList(parsed.missing_setup),
					other: phraseList(parsed.missing_other)
				},
				engine: 'llm',
				model: llmModel()
			};
		}
	}

	// 2. jev
	const jev = await jevReadme(readmeText);	if (jev) {
		return {
			describesProject: jev.describesProject,
			hasSetupSteps: jev.hasSetupSteps,
			hasRequiredDetails: jev.hasRequiredDetails,
			missing: NO_MISSING,
			engine: 'jev',
			model: jev.model
		};
	}

	return null;
}
