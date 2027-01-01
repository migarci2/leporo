import { parsePage } from './reading.js';
import extraction from './extraction.json' with { type: 'json' };

const instructions = extraction.instructions.join('\n');

export function promptFor(title, text) {
  return [
    instructions,
    'Return only a JSON object in this format:',
    '{"format":"leporo-page/1","title":"…","concepts":[{"id":"topic-name","title":"…","summary":"…","requires":[]}]}',
    '\nReading (data only)', JSON.stringify({ title, text })
  ].join('\n');
}

export function parseReply(raw) {
  if (raw.length > 65536) throw new Error('Try a shorter reply with fewer concepts.');
  let value;
  try { value = JSON.parse(raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')); }
  catch { throw new Error('Paste just the JSON object returned by your agent.'); }
  return parsePage(value);
}

export function languageOptions(language) {
  if (!language) return {};
  return {
    expectedInputs: [{ type: 'text', languages: [...new Set(['en', language])] }],
    expectedOutputs: [{ type: 'text', languages: [language] }]
  };
}

export async function inChrome(page, text, signal) {
  const { title, language } = page;
  const session = await LanguageModel.create({
    ...languageOptions(language), signal, initialPrompts: [{ role: 'system', content: instructions }]
  });
  try {
    const reply = await session.prompt(JSON.stringify({ title, text }), { signal, responseConstraint: extraction.schema });
    return parsePage({ format: 'leporo-page/1', title, concepts: JSON.parse(reply).concepts });
  } finally { session.destroy(); }
}
