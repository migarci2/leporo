import { Icon } from '../src/Icon';
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { parsePage, parseReading } from './reading.js';
import { outline } from './extract.js';
import { inChrome, languageOptions, parseReply, promptFor } from './agent.js';
import { deliver, destination, hosted, local, loopback, watch } from './bridge.js';

function Destination({ address, setAddress }) {
  const box = useRef(null);
  const preset = address === local || address === hosted ? address : '';
  const [choice, setChoice] = useState(preset);
  const [error, setError] = useState('');
  async function save(event) {
    event.preventDefault();
    try {
      const url = destination(choice || new FormData(event.currentTarget).get('url'));
      await chrome.storage.local.set({ address: url });
      setAddress(url);
      setError('');
      box.current.open = false;
    } catch { setError('Use a full HTTPS address or an HTTP address on localhost.'); }
  }
  return <details class="settings" ref={box}>
    <summary>Send to <strong>{new URL(address).host}</strong></summary>
    <form onSubmit={save}>
      <label>My Leporo
        <select value={choice} onChange={event => setChoice(event.currentTarget.value)}>
          <option value={local}>Local · 127.0.0.1:4317</option>
          <option value={hosted}>Web · migarci2.github.io</option>
          <option value="">My own installation</option>
        </select>
      </label>
      {!choice && <label>App address
        <input required name="url" type="url" defaultValue={preset ? '' : address} placeholder="https://study.example.org/app.html" />
      </label>}
      <p>Only choose a site you trust. Each address keeps its own graph in this browser.</p>
      <button>Use this address</button>
      {error && <p role="alert">{error}</p>}
    </form>
  </details>;
}

function PersonalAgent({ title, text, accept }) {
  const [reply, setReply] = useState('');
  const [copied, setCopied] = useState('');
  const [error, setError] = useState('');
  const prompt = useRef(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(promptFor(title, text));
      setCopied('Copied. Paste into your agent, then bring back the JSON.');
    } catch {
      prompt.current.hidden = false;
      prompt.current.focus();
      prompt.current.select();
      setCopied('Copy the selected prompt, including the passage.');
    }
  }
  return <details class="agent">
    <summary>Use your own agent</summary>
    <p>Copy the passage and instructions to Codex, Claude or another agent you trust. Use a chat with tools off.</p>
    <button onClick={copy} disabled={!text.trim()}>Copy agent prompt</button>
    <textarea ref={prompt} hidden readOnly aria-label="Agent prompt" value={promptFor(title, text)} />
    <p role="status">{copied}</p>
    <label>Agent reply
      <textarea rows="4" spellcheck={false} maxLength="65536" placeholder="Paste the JSON here" value={reply}
        onInput={event => { setError(''); setReply(event.currentTarget.value); }} />
    </label>
    <button disabled={!reply.trim()} onClick={() => {
      try { accept(parseReply(reply)); } catch (e) { setError(e.message); }
    }}>Preview concepts</button>
    {error && <p role="alert">{error}</p>}
  </details>;
}

function fromPublisher(raw) {
  try { return raw ? parsePage(JSON.parse(raw)) : null; } catch { return null; }
}

function Capture({ page, address }) {
  const [published] = useState(() => fromPublisher(page.raw));
  const [draft, setDraft] = useState(published);
  const [text, setText] = useState(page.text);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [available, setAvailable] = useState(false);
  const [working, setWorking] = useState(false);
  const run = useRef(null);
  useEffect(() => {
    globalThis.LanguageModel?.availability(languageOptions(page.language)).then(state => setAvailable(state === 'available')).catch(() => {});
    return () => run.current?.abort();
  }, []);
  const via = !draft ? 'outline' : draft === published ? 'publisher' : 'agent';
  function preview(value) {
    setError('');
    setMessage('');
    setDraft(value);
    window.scrollTo(0, 0);
  }
  async function askChrome() {
    setWorking(true);
    setError('');
    run.current = new AbortController();
    try { preview(await inChrome(page, text, run.current.signal)); }
    catch { setError('Chrome could not extract concepts. Try a shorter passage or use your own agent.'); }
    finally { setWorking(false); }
  }
  function reading() {
    return parseReading({ ...(draft || outline(page.title, text)), url: page.url, via });
  }
  async function send(extract = false) {
    setError('');
    setSending(true);
    setMessage('Opening Leporo…');
    try {
      await deliver(address, { reading: reading(), ...(extract ? { excerpt: text } : {}) }, ok => {
        setSending(false);
        setMessage(ok ? 'Ready to review in Leporo. Save there to keep it.' : '');
        if (!ok) setError('Could not reach Leporo. Start your local server or change the address below. You can also download the draft.');
      });
    } catch (e) { setError(e.message); setMessage(''); setSending(false); }
  }
  function download() {
    try {
      const file = new Blob([JSON.stringify(reading(), null, 2)], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = 'reading.leporo-reading.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    } catch (e) { setError(e.message); }
  }
  const enabled = !!draft || !!text.trim();
  return <section>
    <p class="origin" title={page.url}>{new URL(page.url).host}</p>
    <h1>{draft?.title || page.title}</h1>
    {draft ? <>
      <p class="caption">{via === 'publisher' ? 'From the author' : 'Agent draft'} · {draft.concepts.length} {draft.concepts.length === 1 ? 'concept' : 'concepts'}</p>
      <ol class="concepts">
        {draft.concepts.map(item => <li key={item.id}>
          <strong>{item.title}</strong>
          <p>{item.summary}</p>
          {!!item.requires.length && <small>Builds on {item.requires.map(id =>
            draft.concepts.find(c => c.id === id)?.title || id.replaceAll('-', ' ')).join(', ')}</small>}
        </li>)}
      </ol>
      <button class="primary" disabled={sending} onClick={() => send()}>Review in Leporo <Icon name="right" /></button>
      {!!page.text && <button class="link" onClick={() => preview(null)}>Use {page.selection ? 'my selection' : 'the article text'} instead</button>}
    </> : <>
      {page.raw !== null && !published && <p class="warning">This page has an invalid Leporo block. Check the passage below.</p>}
      <label class="passage">{page.selection ? 'Your selection' : 'Article text'}
        <textarea rows="7" maxLength="12000" value={text} readOnly={working} placeholder="Select a passage and click Leporo again, or paste it here."
          onInput={event => { setText(event.currentTarget.value); setError(''); setMessage(''); }} />
      </label>
      {page.truncated && <p>Limited to 12,000 characters. Select a smaller section for a closer reading.</p>}
      <h2>Extract concepts</h2>
      {available && <button class="primary" disabled={!enabled || working} onClick={askChrome}>
        {working ? 'Reading on device…' : 'Use Gemini in Chrome'}</button>}
      <PersonalAgent title={page.title} text={text} accept={preview} />
      {loopback(address) && <details class="agent">
        <summary>Use the Gemini API</summary>
        <p>Open the edited text in your local app. You decide there whether to send it to Google. Requires <code>leporo serve --gemini</code>.</p>
        <button disabled={!enabled || sending} onClick={() => send(true)}>Review passage in Leporo <Icon name="right" /></button>
      </details>}
      <button class={available ? '' : 'primary'} disabled={!enabled || sending} onClick={() => send()}>Keep a passage <Icon name="right" /></button>
      {text.trim().length > 700 && <p class="limit">The passage draft keeps the first 700 characters.</p>}
      {published && <button class="link" onClick={() => preview(published)}>Use the author’s concepts</button>}
    </>}
    {error && <p role="alert">{error}</p>}
    <p role="status">{message}</p>
    <button class="link download" onClick={download} disabled={!enabled}>Download draft <Icon name="download" /></button>
  </section>;
}

function Panel() {
  const [page, setPage] = useState();
  const [address, setAddress] = useState(local);
  useEffect(() => {
    chrome.storage.local.get('address').then(({ address }) => {
      if (address) setAddress(destination(address));
    }).catch(() => {});
    watch(setPage).catch(() => setPage({ error: 'Could not open this tab. Try clicking Leporo again.' }));
  }, []);
  return <>
    <header>
      <img src="brand/leporo.svg" alt="Leporo" width="101" height="28" />
      <a href={address + '?graph'} target="_blank" rel="noopener">My graph <Icon name="out" /></a>
    </header>
    {page?.url ? <Capture page={page} address={address} key={page.at} /> :
      <section><h1>{page === null ? 'Reading…' : 'Read with Leporo'}</h1>
        {page !== null && <p>{page?.error || 'Open an article or select some text, then click the Leporo icon in your toolbar.'}</p>}
      </section>}
    <Destination address={address} setAddress={setAddress} key={address} />
  </>;
}

render(<Panel />, document.getElementById('panel'));
