/** @typedef {{id:string, title:string, summary:string, requires:string[]}} Concept */
/** @typedef {{format:'leporo-page/1', title:string, concepts:Concept[]}} Page */
/** @typedef {Page & {url:string, via:'publisher'|'agent'|'outline'|'manual'}} Reading */

const controls = /[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u;

/** @param {unknown} value @param {string[]} keys @returns {asserts value is Record<string, unknown>} */
function fields(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !keys.includes(key))) {
    throw new Error('Check the fields in this Leporo reading.');
  }
}

/** @param {unknown} value @param {number} max @param {string} name */
function text(value, max, name) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || controls.test(value)) {
    throw new Error('Use plain text for the ' + name + ' (1–' + max + ' characters).');
  }
  return value.trim();
}

/** @param {unknown} value */
function slug(value) {
  if (typeof value !== 'string' || value.length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
    throw new Error('Use lowercase letters, numbers and single hyphens for concept IDs (1–120 characters).');
  }
  return value;
}

/** @param {unknown} value @returns {Concept} */
function concept(value) {
  fields(value, ['id', 'title', 'summary', 'requires']);
  const { id, title, summary, requires = [] } = value;
  if (!Array.isArray(requires) || requires.length > 8 || requires.includes(id) ||
      new Set(requires).size !== requires.length) {
    throw new Error('List up to eight distinct prerequisites, excluding the concept itself.');
  }
  return { id: slug(id), title: text(title, 200, 'title'), summary: text(summary, 700, 'summary'),
    requires: Array.from(requires, slug) };
}

/** @param {unknown} value @returns {Page} */
export function parsePage(value) {
  fields(value, ['format', 'title', 'concepts']);
  const { format, title, concepts } = value;
  if (format !== 'leporo-page/1') throw new Error('Use the leporo-page/1 format.');
  if (!Array.isArray(concepts) || !concepts.length || concepts.length > 16) {
    throw new Error('Include between one and sixteen concepts.');
  }
  const items = Array.from(concepts, concept);
  const pending = new Map(items.map(item => [item.id, item.requires]));
  if (pending.size !== items.length) throw new Error('Give each concept a unique ID.');
  // Prerequisites from other pages can be resolved later in the reader’s graph.
  while (pending.size) {
    const start = pending.size;
    for (const [id, refs] of pending) {
      if (refs.every(ref => !pending.has(ref))) pending.delete(id);
    }
    if (pending.size === start) throw new Error('The prerequisites form a cycle. Remove a link to break it.');
  }
  return { format, title: text(title, 200, 'title'), concepts: items };
}

/** @param {unknown} raw */
export function sourceUrl(raw) {
  const invalid = 'Use a full HTTP or HTTPS address without a username or password.';
  if (typeof raw !== 'string' || controls.test(raw) || !/^https?:\/\/[^/\\\s]/i.test(raw)) throw new Error(invalid);
  let url;
  try { url = new URL(raw); } catch { throw new Error(invalid); }
  if (url.username || url.password) throw new Error(invalid);
  url.search = '';
  url.hash = '';
  if (url.href.length > 4096) throw new Error('Use an HTTP or HTTPS address up to 4,096 characters long.');
  return url.href;
}

/** @param {unknown} value @returns {Reading} */
export function parseReading(value) {
  fields(value, ['format', 'title', 'concepts', 'url', 'via']);
  const { url, via, ...page } = value;
  if (via !== 'publisher' && via !== 'agent' && via !== 'outline' && via !== 'manual') {
    throw new Error('Choose a valid reading source.');
  }
  return { ...parsePage(page), url: sourceUrl(url), via };
}
