import { useEffect, useRef, useState } from 'preact/hooks';
import { parsePage, sourceUrl, type Reading } from '../../extension/reading.js';
import type { Delivery } from './readings';

/** The text a person is about to send, and where it comes from. Gemini’s answer goes on to review. */
export function Passage({ item, cloud, done, cancel }: { item: Delivery; cloud: boolean; done: (reading: Reading) => void; cancel: () => void }) {
  const { reading, excerpt } = item;
  const [title, setTitle] = useState(reading.title);
  const [address, setAddress] = useState(reading.url);
  const [text, setText] = useState(excerpt!);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  // An answer that arrives after Cancel must not replace what the person is doing now.
  const open = useRef(true);
  useEffect(() => () => { open.current = false; }, []);
  async function extract() {
    setError('');
    setWaiting(true);
    try {
      const url = sourceUrl(address);
      const response = await fetch('/api/extract', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
        body: JSON.stringify({ title, text }), signal: AbortSignal.timeout(45000)
      });
      const result = await response.json().catch(() => null);
      // The local reader answers with a plain sentence and Leporo Cloud with a code and a sentence.
      if (!response.ok || !result) throw new Error(result?.error?.message || result?.error ||
        (cloud ? 'The server did not answer. Try again in a moment.' : 'Start the local app with leporo serve --gemini and a server-side GEMINI_API_KEY.'));
      const page = parsePage(result);
      if (open.current) done({ ...page, url, via: 'agent' });
    } catch (e) {
      setError(e instanceof Error && e.constructor === Error ? e.message : 'Could not reach Gemini. Check your connection and try again.');
      setWaiting(false);
    }
  }
  // Only the button sends. Enter in a field does not.
  return <form onSubmit={event => event.preventDefault()}>
    <h1>{excerpt ? 'Review passage' : 'Read with Gemini'}</h1>
    <p class="intro">{cloud ? 'Google’s Gemini API will read this title and passage. Leave out anything private.' :
      'Your local server will send this title and passage to Gemini. API charges may apply.'}</p>
    <label>Article title<input value={title} required maxLength={200} disabled={waiting}
      onInput={e => setTitle(e.currentTarget.value)} /></label>
    {!reading.url && <label>Address<input type="url" value={address} required maxLength={4096} disabled={waiting} placeholder="https://"
      onInput={e => setAddress(e.currentTarget.value)} /></label>}
    <label>Passage<textarea rows={10} value={text} required maxLength={12000} disabled={waiting}
      onInput={e => setText(e.currentTarget.value)} /></label>
    {error && <p class="problem" role="alert">{error}</p>}
    <div class="button-row">
      <button type="button" class="button primary" disabled={waiting || !title.trim() || !text.trim()}
        onClick={event => { if (event.currentTarget.form!.reportValidity()) extract(); }}>{waiting ? 'Extracting…' : 'Send to Gemini'}</button>
      <button type="button" class="subtle" onClick={cancel}>Cancel</button>
    </div>
  </form>;
}
