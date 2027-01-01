import { Icon } from '../Icon';
import { useState } from 'preact/hooks';
import { parsePage, parseReading, type Concept, type Reading } from '../../extension/reading.js';
import { changeReading, provenance, type Delivery, type Idea } from './readings';

interface Props {
  item: Delivery;
  existing?: Reading;
  ideas: Map<string, Idea>;
  finish: (focus?: string) => void;
}

// A second passage often has the same article title and generated ID as the first.
function appendPassage(saved: Reading, passage: Reading) {
  const [next] = passage.concepts;
  if (saved.concepts.length >= 16 || saved.concepts.some(c => c.summary === next.summary)) return;
  let id = next.id, n = 1;
  while (saved.concepts.some(c => c.id === id)) id = next.id.slice(0, 117).replace(/-$/, '') + '-' + ++n;
  const title = saved.concepts.some(c => c.title === next.title) ? next.summary.slice(0, 80).replace(/\p{Cs}$/u, '') : next.title;
  return [...saved.concepts, { ...next, id, title }];
}

export function ReadingEditor({ item, existing, ideas, finish }: Props) {
  const [draft, setDraft] = useState(item.reading);
  const [excerpt, setExcerpt] = useState(item.excerpt);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const unchanged = JSON.stringify(existing) === JSON.stringify(draft);
  const editing = existing === item.reading;
  const [expanded, setExpanded] = useState(editing);
  const [keys, setKeys] = useState(draft.concepts.map((_, i) => i));
  const { url, title, concepts, via } = draft;
  const combined = existing && !editing && via === 'outline' && concepts.length === 1 && appendPassage(existing, draft);
  const appended = existing && !editing && concepts.length > existing.concepts.length &&
    existing.concepts.every((c, i) => concepts[i] === c);
  function edit(changes: Partial<Reading>) {
    setError('');
    setDraft({ ...draft, ...changes, via: 'manual' });
  }
  function update(i: number, patch: Partial<Concept>) {
    edit({ concepts: concepts.map((c, j) => i === j ? { ...c, ...patch } : c) });
  }
  function rename(i: number, id: string) {
    const old = concepts[i].id;
    edit({ concepts: concepts.map((c, j) => i === j ? { ...c, id } :
      old && id && c.requires.includes(old) ? { ...c, requires: c.requires.map(r => r === old ? id : r) } : c) });
  }
  function save() {
    try {
      const reading = parseReading(draft);
      if (!unchanged) changeReading(existing, reading);
      finish(reading.concepts[appended ? existing.concepts.length : 0].id);
    } catch (e) {
      setError(e instanceof DOMException ? 'Could not save this reading. Check your browser storage.' : (e as Error).message);
    }
  }
  async function extract() {
    setWaiting(true);
    setError('');
    try {
      const response = await fetch('/api/extract', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        credentials: 'omit', redirect: 'error',
        body: JSON.stringify({ title, text: excerpt }), signal: AbortSignal.timeout(45000)
      });
      if (response.status === 404) throw new Error('Start the local app with leporo serve --gemini and a server-side GEMINI_API_KEY.');
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not extract this passage.');
      const proposed = parsePage(result);
      setDraft({ ...proposed, url, via: 'agent' });
      setKeys(proposed.concepts.map((_, i) => i));
      setExcerpt(undefined);
    } catch (e) {
      setError(e instanceof Error && e.constructor === Error ? e.message :
        'Could not reach the local extractor. Check that Leporo is running with --gemini.');
    } finally { setWaiting(false); }
  }
  const alert = error && <p class="problem" role="alert">{error}</p>;
  const cancel = <button type="button" class="subtle" onClick={() => finish()}>Cancel</button>;
  if (excerpt !== undefined) return <>
    <h1>Review passage</h1>
    <p class="intro">Check what you want to send. Gemini will receive this title and passage through your local server. API charges may apply.</p>
    <label>Article title<input value={title} required maxLength={200} disabled={waiting}
      onInput={e => setDraft({ ...draft, title: e.currentTarget.value })} /></label>
    <label>Passage<textarea rows={10} value={excerpt} maxLength={12000} disabled={waiting}
      onInput={e => setExcerpt(e.currentTarget.value)} /></label>
    {alert}
    <div class="button-row">
      <button class="button primary" disabled={waiting || !title.trim() || !excerpt.trim()} onClick={extract}>
        {waiting ? 'Extracting…' : 'Send to Gemini'}</button>
      {cancel}
    </div>
  </>;

  return <form onSubmit={e => { e.preventDefault(); save(); }}>
    <h1>{editing ? 'Edit reading' : 'Review reading'}</h1>
    <p class="intro">{provenance[via]} · <a href={url} target="_blank" rel="noopener noreferrer">{url} <Icon name="out" /></a></p>
    {!editing && existing && <div class="notice">
      {unchanged ? 'This reading is already in your graph.' : appended ? 'Your saved concepts are included below.' :
        'A reading from this address is already saved. Updating it replaces the saved version, including any edits.'}
      <details>
        <summary>See saved version</summary>
        {existing.concepts.map(c => <p key={c.id}><strong>{c.title}</strong> · {c.summary}</p>)}
      </details>
      {combined && <button class="button" type="button" onClick={() => {
        edit({ title: existing.title, concepts: combined });
        setKeys(combined.map((_, i) => i));
      }}>Keep both passages</button>}
    </div>}
    {expanded ? <>
      <label>Article title<input required maxLength={200} value={title} onInput={e => edit({ title: e.currentTarget.value })} /></label>
      <p class="hint">A matching ID links this idea to an existing concept. Change the ID to keep it separate.</p>
    </> : <h2 class="reading-title">{title}</h2>}
    {concepts.map((c, i) => {
      const known = ideas.get(c.id);
      const connections = c.requires.map(id => concepts.find(concept => concept.id === id)?.title || ideas.get(id)?.title || id);
      const links = <>
        {known && (known.lessons.length > 0 || known.pages.some(p => p.url !== url)) &&
          <p class="match">Connects to <strong>{known.title}</strong></p>}
        {!!connections.length && <p class="match">Builds on <strong>{connections.join(' · ')}</strong></p>}
      </>;
      if (!expanded) return <div key={keys[i]} class="reading-preview">
        <strong>{c.title}</strong>
        <p>{c.summary}</p>
        {links}
      </div>;
      return <fieldset key={keys[i]}>
        <legend>Concept {i + 1}</legend>
        <label>Title<input required maxLength={200} value={c.title} onInput={e => update(i, { title: e.currentTarget.value })} /></label>
        <label>What to remember<textarea required maxLength={700} rows={3} value={c.summary}
          onInput={e => update(i, { summary: e.currentTarget.value })} /></label>
        {links}
        <details open={keys[i] >= item.reading.concepts.length}>
          <summary>Concept ID and prerequisites</summary>
          <label>Concept ID
            <input required spellcheck={false} defaultValue={c.id} list="idea-ids" maxLength={120} placeholder="segment-clamping"
              onChange={e => rename(i, e.currentTarget.value)} />
          </label>
          <label>Prerequisite IDs, separated by commas
            <input key={concepts.map(c => c.id).join()} defaultValue={c.requires.join(', ')} spellcheck={false} placeholder="projection, fractions"
              onInput={e => update(i, { requires: e.currentTarget.value.split(',').map(s => s.trim()).filter(Boolean) })} />
          </label>
        </details>
        {concepts.length > 1 && <button class="subtle" type="button" aria-label={'Remove concept ' + (i + 1)}
          onClick={() => {
            edit({ concepts: concepts.filter((_, j) => i !== j) });
            setKeys(keys.filter((_, j) => i !== j));
          }}>Remove concept</button>}
      </fieldset>;
    })}
    <datalist id="idea-ids">{[...ideas.values()].map(({ id, title }) => <option value={id} key={id}>{title}</option>)}</datalist>
    {expanded && concepts.length < 16 && <button type="button" class="subtle" onClick={() => {
      edit({ concepts: [...concepts, { id: '', title: '', summary: '', requires: [] }] });
      setKeys([...keys, Math.max(...keys) + 1]);
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.reading-editor fieldset:last-of-type input')?.focus());
    }}><Icon name="plus" /> Add concept</button>}
    {!expanded && <p class="hint">Saving a reading leaves lesson progress unchanged.</p>}
    {alert}
    <div class="button-row">
      <button class="button primary" type="submit">{unchanged ? 'View in graph' : existing ? 'Update reading' : 'Save to graph'}</button>
      {!expanded && <button class="subtle" type="button" onClick={() => {
        setExpanded(true);
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.reading-editor input')?.focus());
      }}>Edit draft</button>}
      {cancel}
    </div>
  </form>;
}
