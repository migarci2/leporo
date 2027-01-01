import { Icon, type IconName } from '../Icon';
import { Video } from '../Video';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ago, type Comment, type Lesson, type Me, type Step } from './api';
import { Account } from './Account';
import { Hare } from './Hare';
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
export function useText(key: string, initial = '') {
  const name = 'leporo.text.' + key;
  const [text, setText] = useState(() => { try { return sessionStorage.getItem(name) ?? initial; } catch { return initial; } });
  return [text, (next: string) => {
    setText(next);
    try { next !== initial ? sessionStorage.setItem(name, next) : sessionStorage.removeItem(name); } catch { /* It stays on the page. */ }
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

/** A button that asks again. The page of an experience can change what is around its frame, and nothing moves a dialog. */
export function Sure({ label, title, run, class: name, disabled }: { label: string; title: string; run: () => Promise<unknown>; class?: string; disabled?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [ready, setReady] = useState(false);
  return <>
    <button type="button" class={name || 'button'} disabled={disabled} onClick={() => {
      dialog.current!.showModal();
      // The second half of a double click doesn’t count as an answer.
      setReady(false); setTimeout(() => setReady(true), 600);
    }}>{label}</button>
    <dialog ref={dialog} class="sure" aria-label={label}>
      <p>{title}</p>
      <div class="actions"><Act class="button primary" disabled={!ready} run={async () => { await run(); dialog.current?.close(); }}>{label.split(' ')[0]}</Act>
        <button type="button" class="button" autofocus onClick={() => dialog.current!.close()}>Cancel</button></div>
    </dialog>
  </>;
}

/** The bar above every page. A course adds its name and its tabs. */
export function Top({ me, path, children }: { me?: Me | null; path?: ComponentChildren; children?: ComponentChildren }) {
  return <header class="top">
    <nav aria-label="Main">
      <a href="index.html" class="brand"><img src="brand/leporo.svg" width="120" height="37" alt="Leporo" /></a>
      <span class="crumbs"><a href="#">Community</a>{path}</span>
      <a class="mine" href="app.html?courses" aria-label="My courses"><Icon name="book" /><span>My courses</span></a>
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
      <Hare login={item.author.login} /><Name login={item.author.login} /> {verdicts[item.review]} <time dateTime={item.at}>{ago(item.at)}</time></p>}
    {(!item.review || item.body.trim()) && <div class="said">
      <Hare login={item.author.login} size={3} />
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
/** The two marks that lessons use, as in the reader: `code` and **bold**. */
const rich = (text: string) => text.split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((part, i) => i % 2 === 0 ? part
  : part[0] === '`' ? <code key={i}>{part.slice(1, -1)}</code> : <strong key={i}>{part.slice(2, -2)}</strong>);
const Line = ({ text, other }: { text: string; other?: string }) =>
  <>{other === undefined || other === text ? rich(text) : words(other, text)}</>;

function Media({ items }: { items: NonNullable<Step['media']> }) {
  return <>{items.map((item, i) => item.type === 'video' && item.src.startsWith('data:') ? <Video media={item} key={i} /> : <figure class="media" key={i}>
    {!item.src.startsWith('data:') ? <a href={item.src} rel="nofollow noopener">{item.type === 'image' ? item.alt : 'Video'} <Icon name="out" /></a>
      : <img src={item.src} alt={(item as { alt: string }).alt} />}
    {item.caption && <figcaption class="note">{item.caption}</figcaption>}
    {item.type === 'video' && <details><summary>Transcript</summary><p>{item.transcript}</p></details>}
  </figure>)}</>;
}

/** Runs the page of an experience in its closed frame. */
function Stage({ html, step, check, done, failed }: {
  html: string; step: Step; check?: boolean; done: (passed: boolean) => void; failed: (message: string) => void;
}) {
  const stage = useRef<HTMLDivElement>(null), task = [step.title, ...step.body].join('\n');
  useEffect(() => {
    const run = LeporoCourses.play(html, { title: step.title!, task, data: step.data, check, onfinish: result => done(result.passed), onerror: failed });
    stage.current!.replaceChildren(run.element);
    return run.stop;
  }, [html, task, JSON.stringify(step.data), check]);
  return <div class="stage" ref={stage} />;
}

/** An activity. Somebody else's code waits for a click. The author's own page, a plain string, runs at once. */
function Activity({ step, source, check, done }: {
  step: Step; source: string | (() => Promise<string>); check?: boolean; done: (passed: boolean) => void;
}) {
  const [loaded, load] = useState<string>();
  const [problem, setProblem] = useState('');
  const html = typeof source === 'string' ? source : loaded;
  useEffect(() => setProblem(''), [html, step]);
  return <>
    {html !== undefined ? <Stage html={html} step={step} check={check} done={done} failed={message =>
      // Only authors read what their own page says. Anyone else’s words don’t belong in our alerts.
      setProblem(typeof source === 'string' ? message : 'This activity ran into a problem.')} />
      : <div class="stage idle"><Act class="button primary" run={async () => load(await (source as () => Promise<string>)())}>Run</Act></div>}
    {problem && <p class="problem" role="alert">{problem}</p>}
  </>;
}

const launch = (step: Step) => `${step.speed} m/s from ${step.angle}°, target ${step.target} ± ${step.tolerance} m`;
/** An exercise you can answer, wherever it appears. `other` marks what differs from another version, `old` says this is the earlier one.
    `lesson` names the step whose result this one uses. */
export function Exercise({ step, lesson, other, old, edit, source, check }: {
  step: Step; lesson?: Lesson; other?: Step; old?: boolean; edit?: () => void; source?: string | (() => Promise<string>); check?: boolean;
}) {
  const [picked, pick] = useState<number>();
  const [passed, finish] = useState<boolean>();
  const lines = (now?: string[], then?: string[]) => now?.map((line, i) =>
    <p key={i}><Line text={line} other={other && (then?.[i] ?? '')} /></p>);
  const right = picked === step.answer;
  return <div class="exercise">
    {step.title && (step.experience || step.type !== 'text' && step.type !== 'example') && <h3><Line text={step.title} other={other && (other.title ?? '')} /></h3>}
    {lines(step.body, other?.body)}
    {step.type === 'trajectory' && <p class="facts"><Line text={launch(step)} other={other && launch(other)} /></p>}
    {step.from && <p class="note">Uses the result of “{lesson?.steps.find(item => item.id === step.from)?.title}”.</p>}
    {step.media && <Media items={step.media} />}
    {step.type === 'activity' && source !== undefined && <Activity step={step} source={source} check={check} done={finish} />}
    {passed !== undefined && <p class={'verdict ' + (passed ? 'right' : 'wrong')} role="status">{passed ? <><Icon name="check" /> Correct</> : <><Icon name="close" /> Not yet</>}</p>}
    {step.cases && <Table rows={[['Input', 'Expected result'], ...step.cases.map(item => [JSON.stringify(item.input), JSON.stringify(item.expected)])]} />}
    {step.hint && <details><summary>Hint</summary><p>{step.hint}</p></details>}
    {step.table && <Table rows={step.table} />}
    {step.method && <ol>{step.method.map((line, i) => <li key={i}><Line text={line} other={other && (other.method?.[i] ?? '')} /></li>)}</ol>}
    {step.options && <div class="choices">{step.options.map((choice, i) =>
      <button type="button" key={i} aria-pressed={i === picked} onClick={() => pick(i)}
        class={picked === undefined ? '' : i === step.answer ? 'right' : i === picked ? 'wrong' : ''}>
        <span>{i + 1}</span><span><Line text={choice} other={other && (other.options?.[i] ?? '')} /></span>
        {other && i === step.answer && step.answer !== other.answer && <small>{old ? 'old' : 'new'} answer</small>}
      </button>)}</div>}
    {picked !== undefined && <p class={'verdict ' + (right ? 'right' : 'wrong')} role="status">
      {right ? <><Icon name="check" /> Correct</> : <><Icon name="close" /> The answer is {step.options![step.answer!]}</>}</p>}
    {step.solution && <details open={picked !== undefined || passed || undefined} key={String(picked !== undefined || !!passed)}>
      <summary>Solution</summary>{lines(step.solution, other?.solution)}
    </details>}
    {edit && <button type="button" class="button edit" onClick={edit}><Icon name="pencil" />{step.solution && step.type !== 'example' ? 'Edit exercise' : 'Edit'}</button>}
  </div>;
}
