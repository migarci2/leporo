import { Icon } from '../Icon';
import { useEffect, useRef, useState } from 'preact/hooks';
import { parseReading, type Reading } from '../../extension/reading.js';
import { changeReading, connections, provenance, readings, receive, type Delivery, type Idea } from './readings';
import type { Course } from './model';
import { ReadingEditor } from './ReadingEditor';
import { Passage } from './Passage';

function Neighborhood({ current, ideas, focus }: { current: Idea; ideas: Map<string, Idea>; focus: (id: string) => void }) {
  function neighbors(links: Map<string, string>, side: string) {
    return links.size > 0 && <div class={side}>
      {[...links].map(([id, kind]) => <button key={id} onClick={() => focus(id)}>
        <small>{kind}</small><strong>{ideas.get(id)!.title}</strong>
      </button>)}
    </div>;
  }
  return <section class="neighborhood" aria-label="Concept connections">
    {neighbors(current.before, 'previous')}
    <div class="here" aria-live="polite">
      <img key={current.id} alt="" width="48" height="48" src="brand/hare.svg" />
      <h2>{current.title}</h2>
    </div>
    {neighbors(current.after, 'following')}
  </section>;
}

function Clipper({ open }: { open: boolean }) {
  return <details class="clipper" open={open}>
    <summary>Save articles from Chrome</summary>
    <p>Unzip the extension. In <code>chrome://extensions</code>, enable Developer mode, click <strong>Load unpacked</strong> and select the folder.</p>
    <p>On an article or selection, click Leporo and choose this app under <strong>Send to</strong>.</p>
    <div class="button-row">
      <a class="button" download href="site/leporo-chrome.zip">Download extension <Icon name="download" /></a>
      <a class="subtle" href="web.html">Try an article <Icon name="right" /></a>
      <a class="subtle" href="web.html#publish">For authors</a>
    </div>
  </details>;
}

const blank: Reading = { format: 'leporo-page/1', title: '', url: '', via: 'outline', concepts: [] };

export function Graph({ courses, initial }: { courses: Course[]; initial: string | null }) {
  const { sources, warning } = readings();
  const ideas = connections(courses, sources);
  const [picked, setPicked] = useState(() => new URLSearchParams(location.hash.slice(1)).get('concept') || initial);
  const current = ideas.get(picked || '') || ideas.get(sources[0]?.concepts[0].id) || ideas.values().next().value;
  const [editor, setEditor] = useState<{ item: Delivery; existing?: Reading }>();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [confirm, setConfirm] = useState<Reading>();
  const [loading, setLoading] = useState(location.hash.startsWith('#leporo='));
  const [helper, setHelper] = useState<Awaited<ReturnType<typeof LeporoCourses.abilities>>>();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { LeporoCourses.abilities().then(setHelper); }, []);

  function top() {
    requestAnimationFrame(() => {
      const area = document.getElementById('work')!;
      const heading = area.querySelector('h1')!;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'nearest' });
      document.getElementById('app')!.scrollTop = 0;
    });
  }
  function review(item: Delivery, existing = sources.find(s => s.url === item.reading.url)) {
    setError('');
    setMessage('');
    setConfirm(undefined);
    setEditor({ item, existing });
    top();
  }
  useEffect(() => {
    if (loading) receive().then(data => review(data)).catch(e => setError(e.message)).finally(() => setLoading(false));
  }, []);
  async function load(file?: File) {
    if (!file) return;
    try {
      if (file.size > 131072) throw new Error('Choose a reading draft up to 128 KB.');
      review({ reading: parseReading(JSON.parse(await file.text())) });
    } catch (e) {
      setError(e instanceof SyntaxError ? 'Select a Leporo reading JSON file.' : (e as Error).message);
    }
  }
  function focus(id: string, fromSelect = false) {
    setMessage('');
    setPicked(id);
    // Keep personal concept IDs out of HTTP requests, even on reload.
    try { history.replaceState(null, '', 'app.html?graph#concept=' + id); } catch { /* Local files may restrict URL changes. */ }
    if (!fromSelect) top();
  }
  function remove(source: Reading) {
    try {
      changeReading(source);
      setMessage('Reading removed. Lesson progress unchanged.');
      setConfirm(undefined);
      setError('');
    } catch (e) { setError(e instanceof DOMException ? 'Could not remove this reading.' : (e as Error).message); }
  }
  if (loading) return <p role="status">Opening your draft…</p>;
  if (editor) return <section class="reading-editor">
    {editor.item.excerpt !== undefined ? <Passage item={editor.item} source={helper?.source ?? null} done={reading => review({ reading })}
      cancel={() => { setEditor(undefined); top(); }} /> :
    <ReadingEditor {...editor} ideas={ideas} finish={id => {
      setEditor(undefined);
      if (id) {
        focus(id);
        setMessage('Saved to graph.');
      } else top();
    }} />}
  </section>;

  const lesson = current?.lessons[0]?.lessons.find(l => l.id === current.id);
  return <div class="graph">
    <div class="page-title">
      <h1>Graph</h1>
      <input type="file" accept=".json,application/json" hidden ref={input} aria-label="Reading file" onChange={event => {
        load(event.currentTarget.files?.[0]);
        event.currentTarget.value = '';
      }} />
      <div class="button-row">
        {helper?.can.includes('extract') && <button class="button primary" onClick={() => review({ reading: blank, excerpt: '' })}>Read with Gemini</button>}
        <button class="button" onClick={() => input.current?.click()}>Import reading</button>
      </div>
    </div>
    {warning && <p class="problem" role="status">{warning}</p>}
    {error && <p class="problem" role="alert">{error}</p>}
    {message && <p class="hint" role="status">{message}</p>}
    {current && <>
      <div class="concept-picker">
        <select aria-label="Explore a concept" value={current.id} onChange={e => focus(e.currentTarget.value, true)}>
          {[...ideas.values()].sort((a, b) => a.title.localeCompare(b.title)).map(n =>
            <option value={n.id} key={n.id}>{n.title}</option>)}
        </select>
        <small>{ideas.size} {ideas.size === 1 ? 'concept' : 'concepts'}</small>
      </div>
      <Neighborhood current={current} ideas={ideas} focus={focus} />
      <div class="insight" aria-live="polite">
        {current.pages.map(page => <div key={page.url}>
          <p>{page.concepts.find(c => c.id === current.id)?.summary}</p>
          <a class="source" href={page.url} target="_blank" rel="noopener noreferrer">{page.title} <Icon name="out" /></a>
        </div>)}
        {lesson && <div>
          <p>{current.lessons[0].data.lessons[current.id].summary}</p>
          {!lesson.missing.length && lesson.mode !== 'learn' && <p>
            <strong>{lesson.mode === 'done' ? (lesson.fluent ? 'Fluent' : 'Check passed') : lesson.label}</strong>
            {lesson.streak > 0 && ' · ' + lesson.streak + ' in a row'}{!!lesson.xp && ' · ' + lesson.xp + ' XP'}
          </p>}
          <small>{current.lessons.map(c => c.entry.title).join(' · ')}</small>
          <a class="source" href={lesson.href + '&return=graph'}>{lesson.missing.length ? 'Read ahead' : 'Open lesson'} <Icon name="right" /></a>
          {lesson.mastered && lesson.mode === 'done' &&
            <a class="source" href={lesson.practice + '&return=graph'}>{lesson.practicing ? 'Resume practice' : 'Practice one step'} <Icon name="right" /></a>}
        </div>}
        {!lesson && !current.pages.length && <p>To link a reading, use the concept ID <code>{current.id}</code>.</p>}
      </div>
    </>}
    <Clipper open={!current} />
    {!!sources.length && <section>
      <h2 class="section-title">Saved readings</h2>
      {sources.map(page => <details class="saved-reading" key={page.url}>
        <summary><strong>{page.title}</strong><small>{new URL(page.url).host} · {provenance[page.via]}</small></summary>
        {page.concepts.map(c => <button key={c.id} class="reading-node" onClick={() => focus(c.id)}>{c.title} <Icon name="right" /></button>)}
        <div class="tools">
          <a href={page.url} target="_blank" rel="noopener noreferrer">Original <Icon name="out" /></a>
          <button class="subtle" onClick={() => review({ reading: page }, page)}>Edit reading</button>
          <a download={page.concepts[0].id + '.leporo-reading.json'}
            href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(page))}>Download</a>
          <button class="subtle" onClick={() => setConfirm(page)}>Remove</button>
        </div>
        {confirm?.url === page.url && <div class="notice">
          <p>Remove this reading and its links from your graph?</p>
          <div class="button-row">
            <button class="button" onClick={() => remove(confirm)}>Remove reading</button>
            <button class="subtle" onClick={() => setConfirm(undefined)}>Cancel</button>
          </div>
        </div>}
      </details>)}
    </section>}
  </div>;
}
