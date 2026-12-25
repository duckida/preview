/**
 * repo manifest — an LLM maps the real file tree to structural roles
 * (bom / schematics / wiring / journal / cad / firmware). we own the tree;
 * every returned path is validated against it, so the model can never
 * invent a file.
 *
 * defaults to hack club ai + deepseek flash; all env overrides optional:
 *   HACKCLUB_AI_KEY  (or LLM_API_KEY) — the only thing you must set
 *   LLM_BASE_URL     default https://ai.hackclub.com/proxy/v1/chat/completions
 *   LLM_MODEL        default deepseek/deepseek-v4.1-flash-1214
 * unconfigured → returns null and callers keep their regex verdicts.
 */
import { llmChatJson, llmConfigured, llmModel } from './llm';
import type { RepoSnapshot } from '$lib/types';

export interface RepoManifest {
	bom: string | null;
	schematics: string[];
	wiring: string | null;
	journal: string | null;
	cadSource: string[];
	cadMesh: string[];
	firmware: string[];
	model: string;
}

const MAX_PATHS_FOR_PROMPT = 700;
const PRUNE_RX = /(^|\/)(node_modules|\.git|dist|build|target|out|\.cache|vendor\/bundle)\//i;
const INTEREST_RX =
	/bom|bill[-_ ]?of[-_ ]?materials|parts?|components?|materials|kicad|\.sch|gerber|wir|schema|circuit|diagram|journal|log|\.step|\.stp|\.f3d|\.stl|\.3mf|firmware|\.ino|\.step|cad|fritzing/i;

export function manifestConfigured(): boolean {
	return llmConfigured();
}

export function prunedPathList(snapshot: RepoSnapshot): string[] {
	const paths = snapshot.files.map((f) => f.path).filter((p) => !PRUNE_RX.test(p));
	if (paths.length <= MAX_PATHS_FOR_PROMPT) return paths;
	const shallow = paths.filter((p) => p.split('/').length <= 3);
	const interesting = paths.filter((p) => p.split('/').length > 3 && INTEREST_RX.test(p));
	return [...shallow, ...interesting].slice(0, MAX_PATHS_FOR_PROMPT);
}

const SYSTEM = `You map a git repository's file tree to structural roles for a hardware/software review tool.

You will receive a numbered list of file paths. Reply with ONLY a JSON object:
{
  "bom": <path|null>,
  "schematics": [<path>...],
  "wiring": <path|null>,
  "journal": <path|null>,
  "cadSource": [<path>...],
  "cadMesh": [<path>...],
  "firmware": [<path>...]
}

Meanings:
- bom: a bill of materials / parts list (csv/xlsx/md/ods — any name: parts list, components, bill of materials…)
- schematics: editable electronics sources: kicad project/schematic/pcb files (.kicad_pro/.kicad_sch/.kicad_pcb), eagle .sch/.brd, fritzing .fzz — NOT exported gerbers
- wiring: a wiring/connection diagram or clear photo of hand wiring (image/pdf). Only when there is no pcb.
- journal: a build journal / devlog / progress log document (not a changelog for releases)
- cadSource: modifiable 3d design sources: .step .stp .f3d .fcstd .scad (also .blend — flagged separately by us)
- cadMesh: mesh-only 3d exports: .stl .3mf .obj
- firmware: microcontroller firmware sources (.ino, platformio/esphome projects, firmware/ or src/ embedded c/c++/micropython main files)

Rules:
- Every path you emit must be copied EXACTLY from the list. If unsure — null/[].
- Do not invent paths. Do not add commentary. JSON only.`;

export async function inferManifest(snapshot: RepoSnapshot): Promise<RepoManifest | null> {
	if (!manifestConfigured()) return null;

	const paths = prunedPathList(snapshot);
	const pathSet = new Set(paths);

	// the answer echoes file paths back, so it needs more room than a short verdict
	const parsed = await llmChatJson(
		SYSTEM,
		paths.map((p, i) => `${i + 1}. ${p}`).join('\n'),
		35_000,
		8192
	);
	if (!parsed || typeof parsed !== 'object') {
		if (parsed === null) console.log('[manifest] no usable response');
		return null;
	}

	const pickPath = (v: unknown): string | null =>
		typeof v === 'string' && pathSet.has(v.trim()) ? v.trim() : null;
	const pickPaths = (v: unknown): string[] =>
		Array.isArray(v)
			? v.map((p) => (typeof p === 'string' ? p.trim() : '')).filter((p) => pathSet.has(p))
			: [];

	const manifest: RepoManifest = {
		bom: pickPath(parsed.bom),
		schematics: pickPaths(parsed.schematics),
		wiring: pickPath(parsed.wiring),
		journal: pickPath(parsed.journal),
		cadSource: pickPaths(parsed.cadSource),
		cadMesh: pickPaths(parsed.cadMesh),
		firmware: pickPaths(parsed.firmware),
		model: llmModel()
	};
	console.log(
		`[manifest] ok (${llmModel()}) bom=${manifest.bom} sch=${manifest.schematics.length} fw=${manifest.firmware.length}`
	);
	return manifest;
}
