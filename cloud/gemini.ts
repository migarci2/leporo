import extraction from '../extension/extraction.json' with { type: 'json' };
import { parsePage } from '../extension/reading.js';
import tutor from '../src/experiences/tutor.json' with { type: 'json' };
import { fields, text as plain } from './courses.ts';
import { check, Problem, readJson, type Env } from './github.ts';

/** What was asked of Gemini in one UTC day, by login. All guests share the empty one. */
export type Use = { day: string; people: Map<string, number> };
// A passage can cost as much as three answers or recordings.
const costs = { extract: 3, judge: 1, speak: 1, listen: 1 };
type Ability = keyof typeof costs;
const each = 60;
const { limits } = tutor;

/** Counts one more request, or answers null when too little is left. Guests can take half of the day’s total. */
export function take(use: Use | undefined, who: string, cost: number, total: number, day = new Date().toISOString().slice(0, 10)): Use | null {
  const people = new Map(use?.day === day ? use.people : []);
  const mine = (people.get(who) ?? 0) + cost;
  let sum = cost;
  for (const count of people.values()) sum += count;
  return sum > total || mine > (who ? each : Math.floor(total / 2)) ? null : { day, people: people.set(who, mine) };
}

export const abilities = (env: Env) => env.GEMINI_API_KEY
  ? { source: 'Gemini', can: ['extract', 'judge', 'speak', 'listen'] } : { source: null, can: [] };

/** One question to Gemini, and the last part of its answer. Nothing is stored, and the key stays in this server. */
async function ask(env: Env, who: string, ability: Ability, body: object, limit = 131_072): Promise<any> {
  const key = env.GEMINI_API_KEY, total = Number(env.GEMINI_DAILY ?? 600);
  const model = ability === 'speak' ? env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-lite-tts' : env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  if (!/^gemini-[a-z\d][a-z\d.-]{0,80}$/.test(model) || !Number.isInteger(total) || !env.meter) {
    throw new Problem('gemini', 503, 'Check the Gemini settings on this server.');
  }
  // Count first, so a failed or slow answer can’t be used to get more.
  const left = await env.meter(who, costs[ability], total).catch(() => {
    throw new Problem('gemini', 503, 'Could not check today’s limit. Try again in a moment.');
  });
  if (!left) {
    throw new Problem('limited', 429, who ? 'You have used Gemini as much as you can today. Try again tomorrow.' :
      'Guests have used up Gemini for today. Sign in with GitHub or try again tomorrow.',
    86_400 - Math.floor(Date.now() / 1000) % 86_400);
  }
  const signal = AbortSignal.timeout(30_000);
  try {
    const response = await fetch((env.GEMINI_API || 'https://generativelanguage.googleapis.com') + '/v1beta/interactions', {
      method: 'POST', redirect: 'manual', signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key!, 'api-revision': '2026-05-20' },
      body: JSON.stringify({ model, ...body })
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      console.warn('Gemini answered ' + response.status);
      if (response.status === 429) throw new Problem('limited', 429, 'Gemini is busy. Try again in a minute.', 60);
      throw new Problem('gemini', 502);
    }
    const { status, steps } = await readJson(response, limit);
    const { type, content } = steps.at(-1), [part] = content;
    check(status === 'completed' && type === 'model_output' && content.length === 1);
    return part;
  } catch (error) {
    if (signal.aborted) throw new Problem('gemini', 504, 'Gemini took too long. Try again with less text.');
    if (error instanceof Problem && error.code !== 'invalid') throw error;
    throw new Problem('gemini', 502);
  }
}

/** An answer in JSON. `read` checks it, and anything it can’t use is Gemini’s mistake, not the person’s. */
async function write<T>(env: Env, who: string, ability: Ability, { instructions, schema }: { instructions: string[]; schema: object },
  input: unknown, max_output_tokens: number, read: (data: any) => T): Promise<T> {
  const part = await ask(env, who, ability, {
    store: false, system_instruction: instructions.join('\n'), input,
    response_format: { type: 'text', mime_type: 'application/json', schema }, generation_config: { max_output_tokens }
  });
  try {
    check(part.type === 'text');
    return read(JSON.parse(part.text));
  } catch (error) {
    if (error instanceof Problem && error.code !== 'invalid') throw error;
    throw new Problem('gemini', 502);
  }
}

const line = (value: string, limit: number) => {
  plain(value, limit);
  check(!/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value));
};
// JSON spells each control character with six, which would make a text much longer than it looks.
const lines = (value: string, limit: number) => {
  plain(value, limit);
  return value.replace(/[^\P{Cc}\t\n\r]/gu, ' ');
};

const requests: Record<Ability, (env: Env, who: string, input: any) => Promise<Response>> = {
  async extract(env, who, input) {
    fields(input, 'title', 'text');
    const { title } = input;
    line(title, 200);
    const text = lines(input.text, 12_000);
    return Response.json(await write(env, who, 'extract', extraction, JSON.stringify({ title, text }), 4096, ({ concepts }) => {
      if (Array.isArray(concepts) && !concepts.length) {
        throw new Problem('gemini', 422, 'Gemini found nothing to study in this passage. Try another one.');
      }
      check(concepts.length <= 8);
      return parsePage({ format: 'leporo-page/1', title, concepts });
    }));
  },

  async judge(env, who, input) {
    fields(input, 'task', 'points', 'answer');
    check(Array.isArray(input.points) && input.points.length > 0 && input.points.length <= limits.points);
    const points = input.points.map((point: string) => lines(point, limits.point));
    const given = { task: lines(input.task, limits.task), points, answer: lines(input.answer, limits.answer) };
    return Response.json(await write(env, who, 'judge', tutor.judge, JSON.stringify(given), 1024, data => {
      check(data.points.length === points.length && data.points.every((point: any) =>
        typeof point.met === 'boolean' && typeof point.quote === 'string') && typeof data.question === 'string');
      return { points: data.points.map(({ met, quote }: any) => ({ met, quote })), question: data.question };
    }));
  },

  async speak(env, who, input) {
    fields(input, 'text');
    line(input.text, limits.speak);
    const part = await ask(env, who, 'speak', {
      input: [{ type: 'user_input', content: [{ type: 'text', text: input.text, annotations: [{ type: 'speech_metadata', style: tutor.speak.style }] }] }],
      response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: 'Kore' }] }
    }, 4_100_000);
    let wav;
    try { wav = Uint8Array.from(atob(part.data), letter => letter.charCodeAt(0)); } catch { /* It isn’t sound. */ }
    const name = (from: number) => String.fromCharCode(...wav!.subarray(from, from + 4));
    if (part.type !== 'audio' || !wav || name(0) !== 'RIFF' || name(8) !== 'WAVE') throw new Problem('gemini', 502);
    return new Response(wav, { headers: { 'content-type': 'audio/wav' } });
  },

  async listen(env, who, input) {
    fields(input, 'audio', 'type');
    const { audio, type } = input;
    check(typeof audio === 'string' && audio.length > 0 && audio.length % 4 === 0 && audio.length * 3 / 4 <= limits.audio + 2
      && /^[a-zA-Z\d+/]+={0,2}$/.test(audio) && ['audio/webm', 'audio/ogg', 'audio/mp4'].includes(type));
    const sound = [{ type: 'audio', data: audio, mime_type: type === 'audio/mp4' ? 'audio/m4a' : type }];
    return Response.json(await write(env, who, 'listen', tutor.listen, sound, 1024, ({ text }) => {
      check(typeof text === 'string');
      if (!text.trim()) throw new Problem('gemini', 422, 'Nobody could be heard. Try again closer to the microphone.');
      return { text: text.slice(0, limits.answer).toWellFormed() };
    }));
  }
};

export function request(env: Env, ability: string, who: string, input: unknown) {
  if (!env.GEMINI_API_KEY || !Object.hasOwn(requests, ability)) throw new Problem('missing', 404, 'This server has no Gemini key.');
  return requests[ability as Ability](env, who, input);
}
