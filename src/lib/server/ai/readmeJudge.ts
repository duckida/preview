/**
 * unified README judge: prefers the llm (deepseek via hack club ai by
 * default), falls back to jev nouls, else null (→ regex heuristics).
 * shape mirrors jev's verdict so the engine doesn't care which ran.
 */
import { jevReadme } from './jev';
import { llmChatJson, llmModel } from './llm';
import type { ProjectType } from '$lib/types';

export interface ReadmeJudgeVerdict {
	/** 0-1, README explains what this specific project is */
	describesProject: number;
	/** 0-1, README says how to set up / run / build / use this project */
	hasSetupSteps: number;
	/** 0-1, README carries all details a reviewer needs */
	hasRequiredDetails: number;
	/** short phrases the llm says are missing (llm only; [] otherwise) */
	missing: string[];
	engine: 'llm' | 'jev';
	model: string;
}

const MAX_README_CHARS = 24_000;

const SYSTEM = `You evaluate a project's README for a pre-review tool. Reply with ONLY a JSON object:
{"describes_project": boolean, "has_setup": boolean, "has_required_details": boolean, "missing_details": string[]}

Definitions:
- describes_project: true if the README explains what THIS specific project is and does. A generic framework/scaffold template readme ("everything you need to build a svelte project", create-react-app starters, etc.) is false.
- has_setup: true if the README tells the reader how to set up, run, build, play, or use THIS specific project (copy-pasteable steps, or a link to a hosted instance). Generic package-manager boilerplate template commands do not count. For hardware projects, build/assembly/wiring/flash instructions count.
- has_required_details: true when a reviewer gets the full picture from this README alone: what the project is, who it's for, and how to experience it. False for template text or when substantial parts are missing.
- missing_details: short phrases naming what's missing or wrong (empty array if nothing), e.g. ["how to run", "what the project does", "screenshot/photos"].`;

export async function judgeReadme(
	readmeText: string,
	type: ProjectType
): Promise<ReadmeJudgeVerdict | null> {
	const clipped = readmeText.slice(0, MAX_README_CHARS);

	// 1. llm
	const parsed = await llmChatJson(
		SYSTEM,
		`Project type: ${type}\n\nREADME:\n\`\`\`markdown\n${clipped}\n\`\`\``
	);
	if (parsed && typeof parsed === 'object') {
		const num = (v: unknown): number | null =>
			typeof v === 'number' ? Math.max(0, Math.min(1, v)) : v === true ? 1 : v === false ? 0 : null;
		const describes = num(parsed.describes_project);
		const setup = num(parsed.has_setup);
		const detailed = num(parsed.has_required_details);
		if (describes !== null && setup !== null && detailed !== null) {
			const missing = Array.isArray(parsed.missing_details)
				? parsed.missing_details.filter((m: unknown) => typeof m === 'string').slice(0, 6)
				: [];
			return {
				describesProject: describes,
				hasSetupSteps: setup,
				hasRequiredDetails: detailed,
				missing,
				engine: 'llm',
				model: llmModel()
			};
		}
	}

	// 2. jev
	const jev = await jevReadme(readmeText);
	if (jev) {
		return {
			describesProject: jev.describesProject,
			hasSetupSteps: jev.hasSetupSteps,
			hasRequiredDetails: jev.hasRequiredDetails,
			missing: [],
			engine: 'jev',
			model: jev.model
		};
	}

	return null;
}
