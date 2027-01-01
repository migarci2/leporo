import extraction from '../extension/extraction.json' with { type: 'json' };
import { parsePage } from '../extension/reading.js';
import { fields, text as plain } from './courses.ts';
import { check, Problem, readJson, type Env } from './github.ts';

/** The passages sent to Gemini in one UTC day, by login. All guests share the empty one. */
export type Use = { day: string; people: Map<string, number> };
const each = 20;

/** Counts one more passage, or answers null when none are left. Guests can take half of the day’s total. */
export function take(use: Use | undefined, who: string, total: number, day = new Date().toISOString().slice(0, 10)): Use | null {
  const people = new Map(use?.day === day ? use.people : []);
  const mine = people.get(who) ?? 0;
  let sum = 0;
  for (const count of people.values()) sum += count;
  return sum >= total || mine >= (who ? each : Math.floor(total / 2)) ? null : { day, people: people.set(who, mine + 1) };
}

/** Sends one passage that a person has reviewed. Nothing is stored, and the key stays in this server. */
export async function extract(env: Env, input: any, who: string) {
  const key = env.GEMINI_API_KEY, model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite', total = Number(env.GEMINI_DAILY ?? 200);
  if (!key) throw new Problem('missing', 404, 'This server has no Gemini key.');
  if (!/^gemini-[a-z\d][a-z\d.-]{0,80}$/.test(model) || !Number.isInteger(total) || !env.meter) {
    throw new Problem('gemini', 503, 'Check GEMINI_MODEL and GEMINI_DAILY on this server.');
  }
  fields(input, 'title', 'text');
  const { title } = input;
  plain(title, 200);
  check(!/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(title));
  plain(input.text, 12_000);
  // JSON spells each control character with six, which would make a passage much longer than it looks.
  const text = input.text.replace(/[^\P{Cc}\t\n\r]/gu, ' ');
  // Count first, so a failed or slow answer can’t be used to get more.
  const left = await env.meter(who, total).catch(() => {
    throw new Problem('gemini', 503, 'Could not check today’s limit. Try again in a moment.');
  });
  if (!left) {
    throw new Problem('limited', 429, who ? 'Today’s passages are used up. Try again tomorrow.' :
      'Today’s passages for guests are used up. Sign in with GitHub or try again tomorrow.',
    86_400 - Math.floor(Date.now() / 1000) % 86_400);
  }
  const signal = AbortSignal.timeout(30_000);
  try {
    const response = await fetch((env.GEMINI_API || 'https://generativelanguage.googleapis.com') + '/v1beta/interactions', {
      method: 'POST', redirect: 'manual', signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key, 'api-revision': '2026-05-20' },
      body: JSON.stringify({
        model, store: false, system_instruction: extraction.instructions.join('\n'), input: JSON.stringify({ title, text }),
        response_format: { type: 'text', mime_type: 'application/json', schema: extraction.schema },
        generation_config: { max_output_tokens: 4096 }
      })
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      console.warn('Gemini answered ' + response.status);
      if (response.status === 429) throw new Problem('limited', 429, 'Gemini is busy. Try again in a minute.', 60);
      throw new Problem('gemini', 502);
    }
    const { status, steps } = await readJson(response, 131_072);
    const { type, content } = steps.at(-1), [part] = content;
    check(status === 'completed' && type === 'model_output' && content.length === 1 && part.type === 'text');
    const { concepts } = JSON.parse(part.text);
    if (Array.isArray(concepts) && !concepts.length) {
      throw new Problem('gemini', 422, 'Gemini found nothing to study in this passage. Try another one.');
    }
    check(concepts.length <= 8);
    return parsePage({ format: 'leporo-page/1', title, concepts });
  } catch (error) {
    if (signal.aborted) throw new Problem('gemini', 504, 'Gemini took too long. Try a shorter passage.');
    if (error instanceof Problem && error.code !== 'invalid') throw error;
    throw new Problem('gemini', 502);
  }
}
