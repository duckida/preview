/**
 * shared openai-compatible chat client.
 *
 * defaults to hack club ai; a single HACKCLUB_AI_KEY is all that's needed.
 *   LLM_API_KEY   (defaults to HACKCLUB_AI_KEY)
 *   LLM_BASE_URL  (default https://ai.hackclub.com/proxy/v1/chat/completions)
 *   LLM_MODEL     (default deepseek/deepseek-v4.1-flash-1214)
 */
import { env } from '$env/dynamic/private';

export const LLM_DEFAULT_BASE_URL = 'https://ai.hackclub.com/proxy/v1/chat/completions';
export const LLM_DEFAULT_MODEL = 'deepseek/deepseek-v4.1-flash-1214';

export const llmKey = () => env.LLM_API_KEY ?? env.HACKCLUB_AI_KEY ?? '';
export const llmBase = () => env.LLM_BASE_URL || LLM_DEFAULT_BASE_URL;
export const llmModel = () => env.LLM_MODEL || LLM_DEFAULT_MODEL;
export const llmConfigured = () => !!llmKey();

/**
 * one chat completion that must answer with a JSON object.
 * tolerant parser: strips code fences, finds the first {...} block.
 */
export async function llmChatJson(
	system: string,
	user: string,
	timeoutMs = 35_000
): Promise<any | null> {
	if (!llmConfigured()) return null;

	const base = llmBase().replace(/\/$/, '');
	const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;

	try {
		const res = await fetch(endpoint, {
			method: 'POST',
			headers: {
				authorization: `Bearer ${llmKey()}`,
				'content-type': 'application/json'
			},
			body: JSON.stringify({
				model: llmModel(),
				messages: [
					{ role: 'system', content: system },
					{ role: 'user', content: user }
				],
				temperature: 0
			}),
			signal: AbortSignal.timeout(timeoutMs)
		});
		if (!res.ok) {
			console.error(`[llm] ${endpoint} → HTTP ${res.status}`, (await res.text()).slice(0, 300));
			return null;
		}
		const json = await res.json();
		const content = json?.choices?.[0]?.message?.content;
		if (typeof content !== 'string') return null;
		return parseJsonLoose(content);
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
