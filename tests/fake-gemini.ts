/** Stands in for Gemini in tests and in the local demo. It understands nothing: it copies, compares words and beeps. */
import { createHash } from 'node:crypto';

const hash = (text: string) => createHash('sha1').update(text).digest('hex').slice(0, 8);
const long = (text: string) => new Set(text.toLowerCase().match(/\p{L}{5,}/gu) ?? []);

/** A short tone, as a WAV file. */
export function tone(seconds = 0.3) {
  const rate = 24_000, samples = Math.round(rate * seconds), file = Buffer.alloc(44 + samples * 2);
  file.write('RIFF', 0); file.writeUInt32LE(36 + samples * 2, 4); file.write('WAVEfmt ', 8); file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22); file.writeUInt32LE(rate, 24); file.writeUInt32LE(rate * 2, 28);
  file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34); file.write('data', 36); file.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) file.writeInt16LE(Math.round(5000 * Math.sin(i / 9)), 44 + i * 2);
  return file;
}
export const reply = (content: object, status = 'completed') =>
  ({ status, steps: [{ type: 'thought' }, { type: 'model_output', content: [content] }] });
export const json = (data: unknown, status?: string) => reply({ type: 'text', text: JSON.stringify(data) }, status);

export function simulate(body: any) {
  if (body.response_format.type === 'audio') return reply({ type: 'audio', data: tone().toString('base64') });
  if (Array.isArray(body.input)) return json({ text: 'This is a simulated transcript.' });
  const input = JSON.parse(body.input);
  if (input.points) {
    const said = long(input.answer);
    const points = input.points.map((point: string) => {
      const met = [...long(point)].filter(word => said.has(word)).length > 1;
      return { met, quote: met ? input.answer : '' };
    });
    return json({ points, question: points.every((point: any) => point.met) ? '' : 'What else does it tell you?' });
  }
  const sentences: string[] = input.text.match(/[^.!?。]+[.!?。]?/g).map((s: string) => s.trim()).filter(Boolean).slice(0, 3);
  return json({ concepts: sentences.map((summary, i) => ({
    id: 'demo-concept-' + hash(summary), title: summary.split(/\s+/).slice(0, 5).join(' ').slice(0, 80).replace(/[.!?。]$/, ''),
    summary: summary.slice(0, 700), requires: i ? ['demo-concept-' + hash(sentences[i - 1])] : []
  })) });
}
