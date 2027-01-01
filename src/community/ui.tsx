import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { ago, type Comment, type Me, type Step } from './api';
import { Account } from './Account';
import { Avatar } from './Hare';
import { Icon, type IconName } from './Icon';
import { personLink } from './route';

export const useTitle = (title = '') =>
  useLayoutEffect(() => { document.title = (title && title + ' · ') + 'Community · Leporo'; }, [title]);

export function useLoad<T>(load: () => Promise<T>, keys: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const [turn, again] = useState(0);
  useEffect(() => {
    let current = true;
    load().then(data => { if (current) setState({ data }); },
      error => { if (current) setState(old => ({ ...old, error: error.message })); });
    return () => { current = false; };
  }, [...keys, turn]);
  return { ...state, reload: () => again(n => n + 1), set: (data: T) => setState({ data }) };
}

/** Text that survives the trip to GitHub for a permission. */
export function useText(key: string) {
  const name = 'leporo.text.' + key;
  const [text, setText] = useState(() => { try { return sessionStorage.getItem(name) || ''; } catch { return ''; } });
  return [text, (next: string) => {
    setText(next);
    try { next ? sessionStorage.setItem(name, next) : sessionStorage.removeItem(name); } catch { /* It stays on the page. */ }
  }] as const;
}

/** One button for anything that reaches GitHub. It shows its own failure next to where the person clicked. */
export function Act({ run, children, class: name = 'button', disabled, pressed }: {
  run: () => Promise<unknown>; children: ComponentChildren; class?: string; disabled?: boolean; pressed?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <>
    <button type="button" class={name} disabled={disabled || busy} aria-busy={busy} aria-pressed={pressed} onClick={async () => {
      setBusy(true); setError('');
      try { await run(); } catch (e) { setError((e as Error).message); }
      setBusy(false);
    }}>{children}</button>
    {error && <p class="problem" role="alert">{error}</p>}
  </>;
}

/** The bar above every page. A course adds its name and its tabs. */
export function Top({ me, path, children }: { me?: Me | null; path?: ComponentChildren; children?: ComponentChildren }) {
  return <header class="top">
    <nav aria-label="Main">
      <a href="index.html" class="home" aria-label="Leporo"><img src="brand/hare-16.svg" width="32" height="32" alt="" /></a>
      <span class="crumbs"><a href="#">Community</a>{path}</span>
      <a class="button square" href="#new" aria-label="New course"><Icon name="plus" /></a>
      <a class="button" href="app.html?courses"><Icon name="book" /><span>My courses</span></a>
      <Account me={me} />
    </nav>
    {children}
  </header>;
}

export const Waiting = ({ rows = 3 }: { rows?: number }) =>
  <div class="waiting" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <i key={i} />)}</div>;

export const Empty = ({ children }: { children: ComponentChildren }) => <p class="empty">{children}</p>;

const states: Record<string, IconName> = { open: 'pull', draft: 'pull', merged: 'merged', closed: 'closed' };
export const StateIcon = ({ value }: { value: string }) => <span class={'mood ' + value}><Icon name={states[value]} /></span>;
export const State = ({ value }: { value: string }) => <span class={'state ' + value}><Icon name={states[value]} />{value}</span>;

// Text from GitHub stays text. Only plain web links become links.
export function Prose({ text }: { text: string }) {
  return <div class="prose">{text.trim().split(/\n{2,}/).map((block, i) => <p key={i}>
    {block.split(/(https:\/\/[^\s<>()]+|`[^`\n]+`)/).map((part, j) => j % 2 === 0 ? part
      : part[0] === '`' ? <code key={j}>{part.slice(1, -1)}</code>
      : <a key={j} href={part} rel="nofollow noopener">{part}</a>)}
  </p>)}</div>;
}

export const Name = ({ login }: { login: string }) => <a class="name" href={personLink(login)}>{login}</a>;

const verdicts = { approved: 'approved these changes', changes: 'requested changes', comment: 'reviewed' };
const marks: Record<string, IconName> = { approved: 'check', changes: 'pencil', comment: 'eye' };
/** What people wrote, in order. A review adds its verdict above the text. */
export function Conversation({ items }: { items: Comment[] }) {
  return <ol class="conversation">{items.map(item => <li key={(item.review || '') + item.id}>
    {item.review && <p class={'event ' + item.review}><span class="badge"><Icon name={marks[item.review]} /></span>
      <Avatar login={item.author.login} /><Name login={item.author.login} /> {verdicts[item.review]} <time dateTime={item.at}>{ago(item.at)}</time></p>}
    {(!item.review || item.body.trim()) && <div class="said">
      <Avatar login={item.author.login} size={2} />
      <div class="box">
        <p class="head"><span><Name login={item.author.login} /> commented <time dateTime={item.at}>{ago(item.at)}</time></span></p>
        <Prose text={item.body || 'No description.'} />
      </div>
    </div>}
  </li>)}</ol>;
}

export function Table({ rows }: { rows: string[][] }) {
  const [head, ...body] = rows;
  return <div class="table"><table>
    <thead><tr>{head.map((cell, i) => <th scope="col" key={i}>{cell}</th>)}</tr></thead>
    <tbody>{body.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
  </table></div>;
}

/* Words that exist on one side only. Lessons are short, so the plain quadratic table is enough. */
function words(a: string, b: string) {
  const left = a.split(/(\s+)/), right = b.split(/(\s+)/);
  const best = Array.from({ length: left.length + 1 }, () => new Uint16Array(right.length + 1));
  for (let i = left.length - 1; i >= 0; i--) for (let j = right.length - 1; j >= 0; j--) {
    best[i][j] = left[i] === right[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  }
  const kept = new Set<number>();
  for (let i = 0, j = 0; i < left.length && j < right.length;) {
    if (left[i] === right[j]) { kept.add(j++); i++; } else if (best[i + 1][j] >= best[i][j + 1]) i++; else j++;
  }
  // A space between two new words belongs to the change.
  const fresh = right.map((word, j) => word.trim() ? !kept.has(j) : j > 0 && j < right.length - 1 && !kept.has(j - 1) && !kept.has(j + 1));
  const runs: { text: string; fresh: boolean }[] = [];
  right.forEach((text, j) => runs.at(-1)?.fresh === fresh[j] ? runs.at(-1)!.text += text : runs.push({ text, fresh: fresh[j] }));
  return runs.map((run, j) => run.fresh ? <mark key={j}>{run.text}</mark> : run.text);
}
const Line = ({ text, other }: { text: string; other?: string }) =>
  <>{other === undefined || other === text ? text : words(other, text)}</>;

/** An exercise you can answer, wherever it appears. `other` marks what differs from another version, `old` says this is the earlier one. */
export function Exercise({ step, other, old, edit }: { step: Step; other?: Step; old?: boolean; edit?: () => void }) {
  const [picked, pick] = useState<number>();
  const lines = (now?: string[], then?: string[]) => now?.map((line, i) =>
    <p key={i}><Line text={line} other={other && (then?.[i] ?? '')} /></p>);
  const right = picked === step.answer;
  return <div class="exercise">
    {lines(step.body, other?.body)}
    {step.table && <Table rows={step.table} />}
    {step.method && <ol>{step.method.map((line, i) => <li key={i}><Line text={line} other={other && (other.method?.[i] ?? '')} /></li>)}</ol>}
    {step.options && <div class="choices">{step.options.map((choice, i) =>
      <button type="button" key={i} aria-pressed={i === picked} onClick={() => pick(i)}
        class={picked === undefined ? '' : i === step.answer ? 'right' : i === picked ? 'wrong' : ''}>
        <span>{i + 1}</span><span><Line text={choice} other={other && (other.options?.[i] ?? '')} /></span>
        {other && i === step.answer && step.answer !== other.answer && <small>{old ? 'old' : 'new'} answer</small>}
      </button>)}</div>}
    {picked !== undefined && <p class={'verdict ' + (right ? 'right' : 'wrong')} role="status">
      {right ? '✓ Correct' : '✗ The answer is ' + step.options![step.answer!]}</p>}
    {step.solution && <details open={picked !== undefined || undefined} key={String(picked !== undefined)}>
      <summary>Solution</summary>{lines(step.solution, other?.solution)}
    </details>}
    {edit && <button type="button" class="button edit" onClick={edit}><Icon name="pencil" />Edit exercise</button>}
  </div>;
}
