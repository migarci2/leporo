/* Runs the page of a shared experience. Its code is a stranger's, so it gets a closed frame:
   no requests, no storage, no access to Leporo. It can only answer through one message port.
   Two doors have no policy in any browser: WebRTC and preconnect. docs/experiences.md says what they can leak.
   The page that holds the frame must send or declare frame-src 'none', or the frame could navigate away with data. */
import { record } from './schema.js';

const policy = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; " +
  "img-src data: blob:; media-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'";
const style = `*{box-sizing:border-box}html{color:#171717;font:17px/1.5 system-ui,sans-serif;-webkit-text-size-adjust:100%}body{margin:0;padding:2px}
button,input,select,textarea{font:inherit;color:inherit}button{min-height:44px;padding:.4rem 1rem;border:1px solid #c9c9c9;border-radius:4px;background:#fff;cursor:pointer}
input[type=range]{width:100%;min-height:44px;accent-color:#171717}canvas,svg,img{max-width:100%}:focus-visible{outline:2px solid #171717;outline-offset:2px}`;

// This function is turned into text and runs inside the frame, ahead of the author's code.
function client() {
  let port, input, begin;
  const send = (type, value, passed) => port?.postMessage({ type, value, passed });
  const size = () => send('height', Math.ceil(document.documentElement.getBoundingClientRect().height));
  const go = () => {
    if (!input || !begin) return;
    const run = begin;
    begin = null;
    run(input);
  };
  addEventListener('message', event => {
    if (event.source !== parent || port) return;
    port = event.ports[0];
    input = event.data;
    size();
    new ResizeObserver(size).observe(document.documentElement);
    go();
  });
  addEventListener('error', event => send('error', event.message));
  addEventListener('unhandledrejection', event => send('error', String(event.reason)));
  Object.defineProperty(window, 'leporo', { value: Object.freeze({
    start(run) { begin = run; go(); },
    save(value) { send('save', value); },
    finish(passed, value) { send('finish', value, passed === true); }
  }) });
  // No policy covers WebRTC yet, and a nested frame would bring it back.
  for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection']) delete window[name];
  const watch = root => new MutationObserver(() => root.querySelectorAll('iframe,frame,object,embed').forEach(node => node.remove()))
    .observe(root, { childList: true, subtree: true });
  watch(document);
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (options) { const root = attach.call(this, options); watch(root); return root; };
}

const limit = 4096;
/** A small JSON value, or undefined. Everything that leaves the frame goes through here. */
export function small(value, max = limit) {
  try {
    const text = JSON.stringify(value);
    return text === undefined || text.length > max ? undefined : JSON.parse(text);
  } catch { return undefined; }
}

export function play(html, { title, data, check = false, draft, onfinish, onsave, onerror }) {
  const element = document.createElement('iframe'), channel = new MessageChannel();
  // Forms raise their submit event, and the policy still stops them from sending anything.
  element.sandbox = 'allow-scripts allow-forms';
  element.title = title;
  element.referrerPolicy = 'no-referrer';
  element.style.height = '40px';
  element.srcdoc = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + policy + '">' +
    '<style>' + style + '</style><script>(' + client + ')()</script>' + html;
  let loads = 0, timer, latest, tall = 40;
  const save = () => { timer = undefined; onsave?.(latest); };
  const stop = () => { if (timer) { clearTimeout(timer); save(); } channel.port1.close(); element.remove(); };
  element.onload = () => {
    // A second page means that the activity tried to leave. Its place stays, so nothing moves under the pointer.
    if (++loads > 1) {
      const gap = document.createElement('div');
      gap.style.height = tall + 'px';
      element.before(gap);
      stop();
      onerror?.('This activity tried to open another page.');
      return;
    }
    element.contentWindow.postMessage({ data, check, draft }, '*', [channel.port2]);
  };
  channel.port1.onmessage = ({ data: message }) => {
    if (!record(message)) return;
    const { type, value } = message;
    // It only grows. A page that could shrink would bring a button of ours under the next click.
    if (type === 'height' && Number.isFinite(value)) element.style.height = (tall = Math.min(900, Math.max(tall, value))) + 'px';
    else if (type === 'finish') onfinish?.({ passed: message.passed === true, value: small(value) });
    else if (type === 'error') onerror?.(String(value).slice(0, 300));
    else if (type === 'save') {
      // An activity may save on every frame. Storage only needs the last one.
      latest = small(value);
      timer ??= setTimeout(save, 300);
    }
  };
  return { element, stop };
}
