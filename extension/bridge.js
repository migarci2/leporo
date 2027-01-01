import { inspectPage } from './extract.js';
import { sourceUrl } from './reading.js';

export const local = 'http://127.0.0.1:4317/app.html';
export const hosted = 'https://migarci2.github.io/leporo/app.html';

export function loopback(url) {
  return ['localhost', '127.0.0.1'].includes(new URL(url).hostname);
}

export function destination(raw) {
  const url = new URL(raw);
  if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback(url)))) {
    throw new Error('Use HTTPS for hosted Leporo, or HTTP on localhost.');
  }
  url.search = url.hash = '';
  if (!url.pathname.endsWith('/app.html')) url.pathname = url.pathname.replace(/\/?$/, '/app.html');
  return url.href;
}

export async function watch(render) {
  const { id } = await chrome.windows.getCurrent();
  const key = 'read:' + id;
  let latest = 0;
  async function read(request) {
    if (!request || request.at <= latest || Date.now() - request.at > 15000) return;
    latest = request.at;
    render(null);
    try {
      // Reopening the panel must not replay a click after a navigation.
      await chrome.storage.session.remove(key);
      const tab = await chrome.tabs.get(request.tabId);
      if (tab.windowId !== id || !tab.active) throw new Error();
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: inspectPage });
      if (latest === request.at) render({ ...result, url: sourceUrl(result.url), at: request.at });
    } catch {
      if (latest === request.at) render({ error: 'Chrome could not read this tab. Try a regular web article and click the Leporo icon again.' });
    }
  }
  chrome.storage.session.onChanged.addListener(changes => read(changes[key]?.newValue));
  await read((await chrome.storage.session.get(key))[key]);
}

// A single, short-lived delivery in this panel's memory. Only the tab we created
// at the chosen app address can claim it. Page text never goes in the URL.
let pending;
chrome.runtime.onMessageExternal.addListener((message, sender, respond) => {
  if (!pending || sender.frameId !== 0 || sender.tab?.id !== pending.tab ||
      sender.url !== pending.href || message?.type !== 'leporo.receive' || message.ticket !== pending.ticket) return;
  const item = pending;
  pending = null;
  clearTimeout(item.timer);
  respond(item.data);
  item.done(true);
});

export async function deliver(app, data, done) {
  if (pending) throw new Error('Finish the open transfer first.');
  const ticket = crypto.randomUUID();
  const href = destination(app) + '?graph#leporo=' + chrome.runtime.id + '.' + ticket;
  const { id: tab } = await chrome.tabs.create({ active: false, url: 'about:blank' });
  const timer = setTimeout(() => {
    pending = null;
    done(false);
  }, 15000);
  pending = { tab, ticket, href, data, done, timer };
  try { await chrome.tabs.update(tab, { url: href, active: true }); }
  catch {
    clearTimeout(timer);
    pending = null;
    throw new Error('Could not open Leporo. Check your app address.');
  }
}
