/**
 * shared openai-compatible chat client.
 *
 * defaults to hack club ai; a single HACKCLUB_AI_KEY is all that's needed.
 *   LLM_API_KEY   (defaults to HACKCLUB_AI_KEY)
 *   LLM_BASE_URL  (default https://ai.hackclub.com/proxy/v1/chat/completions)
 *   LLM_MODEL     (default deepseek/deepseek-v4.1-flash-1214)
 *   LLM_MAX_TOKENS per-response ceiling (default 16384)
 *   LLM_REASONING_EFFORT  how hard a reasoning model thinks first (default "low", "off" to not send it)
 */
import { env } from '$env/dynamic/private';

export const LLM_DEFAULT_BASE_URL = 'https://ai.hackclub.com/proxy/v1/chat/completions';
export const LLM_DEFAULT_MODEL = 'deepseek/deepseek-v4.1-flash-1214';

export const llmKey = () => env.LLM_API_KEY ?? env.HACKCLUB_AI_KEY ?? '';
export const llmBase = () => env.LLM_BASE_URL || LLM_DEFAULT_BASE_URL;
export const llmModel = () => env.LLM_MODEL || LLM_DEFAULT_MODEL;
export const llmConfigured = () => !!llmKey();

/**
 * ceiling on tokens per response, so every call has a bounded cost (LLM_MAX_TOKENS overrides).
 * reasoning models spend part of this allowance thinking before they write the answer —
 * too low a ceiling cuts the answer off empty (finish_reason "length", no content).
 */
export const LLM_DEFAULT_MAX_TOKENS = 16_384;
export const llmMaxTokens = () =>
	Number(env.LLM_MAX_TOKENS) > 0 ? Number(env.LLM_MAX_TOKENS) : LLM_DEFAULT_MAX_TOKENS;

/**
 * how hard a reasoning model thinks before answering (LLM_REASONING_EFFORT overrides,
 * set it to "off" to not send the field). these calls are short structured verdicts:
 * with reasoning left at its default, a model can burn the whole max_tokens
 * allowance thinking and come back with an empty answer.
 */
export const LLM_DEFAULT_REASONING_EFFORT = 'low';
export const llmReasoningEffort = (): string | null => {
	const v = (env.LLM_REASONING_EFFORT ?? LLM_DEFAULT_REASONING_EFFORT).trim().toLowerCase();
	return !v || v === 'off' || v === 'none' ? null : v;
};

/**
 * one chat completion that must answer with a JSON object.
 * tolerant parser: strips code fences, finds the first {...} block.
 * `maxTokens` is a per-call ceiling, for when a call needs a different one than the default.
 */
export async function llmChatJson(
	system: string,
	user: string,
	timeoutMs = 35_000,
	maxTokens = llmMaxTokens()
): Promise<any | null> {
	if (!llmConfigured()) return null;

	const base = llmBase().replace(/\/$/, '');
	const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
	const headers = {
		authorization: `Bearer ${llmKey()}`,
		'content-type': 'application/json'
	};
	const effort = llmReasoningEffort();
	const body = (withEffort: boolean) =>
		JSON.stringify({
			model: llmModel(),
			messages: [
				{ role: 'system', content: system },
				{ role: 'user', content: user }
			],
			temperature: 0,
			max_tokens: maxTokens,
			...(withEffort && effort ? { reasoning_effort: effort } : {})
		});

	try {
		let res = await fetch(endpoint, {
			method: 'POST',
			headers,
			body: body(true),
			signal: AbortSignal.timeout(timeoutMs)
		});
		// not every provider/model knows reasoning_effort — one retry without it
		if (res.status === 400 && effort) {
			console.warn(`[llm] reasoning_effort=${effort} rejected (HTTP 400) → retrying without it`);
			res = await fetch(endpoint, {
				method: 'POST',
				headers,
				body: body(false),
				signal: AbortSignal.timeout(timeoutMs)
			});
		}
		if (!res.ok) {
			console.error(`[llm] ${endpoint} → HTTP ${res.status}`, (await res.text()).slice(0, 300));
			return null;
		}
		const json = await res.json();
		const choice = json?.choices?.[0];
		const content = choice?.message?.content;
		// what each call actually costs — reasoning tokens are included in completion_tokens
		console.log(
			`[llm] tokens: prompt=${json?.usage?.prompt_tokens ?? '?'} completion=${json?.usage?.completion_tokens ?? '?'} (cap ${maxTokens}, finish_reason: ${choice?.finish_reason ?? 'unknown'})`
		);
		if (typeof content !== 'string') {
			console.error(
				`[llm] no content in response (finish_reason: ${choice?.finish_reason ?? 'unknown'})`
			);
			return null;
		}
		const parsed = parseJsonLoose(content);
		if (!parsed) {
			// finish_reason "length" means the answer was cut off by max_tokens
			console.error(
				`[llm] unparseable JSON (finish_reason: ${choice?.finish_reason ?? 'unknown'}, ${content.length} chars): ${content.slice(0, 200)}`
			);
		}
		return parsed;
	} catch (err) {
		console.error(`[llm] ${endpoint} →`, String(err));
		return null;
	}
}

/** tolerate code fences / leading prose, take the first {...} block */
export function parseJsonLoose(text: string): any | null {
	const cleaned = text.replace(/```(?:json)?\s*([\s\S]*?)```/g, '$1').trim();
	const start = cleaned.indexOf('{');
	const end = cleaned.lastIndexOf('}');
	if (start === -1 || end <= start) return null;
	try {
		return JSON.parse(cleaned.slice(start, end + 1));
	} catch {
		return null;
	}
}
