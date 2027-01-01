import { Icon, Stamp } from '../Icon';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { copies, freeId, lessonIds } from '../app/model';
import { act, ago, api, count, type Card, type Commit, type Copy, type Me, type Repo, type Shared, type Step, type Version } from './api';
import { History, Pulls, Star, Tabs, Topics } from './Course';
import { CopyButton } from './Editor';
import { Hare, Standing } from './Hare';
import { PullView } from './Pull';
import { courseLink, type Route } from './route';
import * as template from './template';
import { NewTopic, TopicView } from './Topic';
import { Act, Empty, Exercise, Name, Top, useLoad, useText, useTitle, Waiting } from './ui';

/** The example lesson that every experience carries, one exercise at a time. */
function Example({ about, source }: { about: Shared; source: string | (() => Promise<string>) }) {
  const [at, go] = useState(0);
  const steps: Step[] = [...about.steps, about.held], i = Math.min(at, steps.length - 1);
  return <div class="body">
    <div class="steps" role="group" aria-label="Exercises">{steps.map((_, n) => <button type="button" key={n} aria-pressed={n === i}
      class={n === steps.length - 1 ? 'check' : ''} onClick={() => go(n)}>{n === steps.length - 1 ? 'Check' : n + 1}</button>)}</div>
    <Exercise step={steps[i]} source={source} check={i === steps.length - 1} key={i} />
  </div>;
}

export function ExperienceView({ route, me }: { route: Extract<Route, { page: 'experience' }>; me: Me | null }) {
  const { repo, tab, item } = route, owner = repo.split('/')[0], github = 'https://github.com/' + repo;
  const version = useLoad(() => me ? api<Version>('repos/' + repo + '/experience') : Promise.resolve(undefined), [repo, !!me]);
  const info = useLoad(() => me ? api<Repo>('repos/' + repo) : Promise.resolve(undefined), [repo, !!me]);
  const history = useLoad(() => me ? api<{ commits: Commit[] }>('repos/' + repo + '/history?all=1') : Promise.resolve(undefined), [repo, !!me]);
  const users = useLoad(() => me ? api<{ courses: Card[] }>('courses') : Promise.resolve({ courses: [] }), [!!me]);
  const [using, setUsing] = useState(false);
  const title = version.data?.about.title;
  useTitle(title);
  const reload = () => { info.reload(); version.reload(); history.reload(); };
  const path = <><i>/</i><a href="#experiences">Experiences</a><i>/</i><a href={courseLink(repo, '')}><strong>{title || repo}</strong></a></>;
  if (!me) return <><Top me={me} path={path} /><section class="wrap narrow"><h1>{repo}</h1>
    <Empty>Shared experiences open on Leporo Cloud.</Empty><a class="button" href={github}>GitHub</a></section></>;
  if (!version.data) return <><Top me={me} path={path} />{version.error ? <section class="wrap narrow"><h1>Experience not found</h1>
    <Empty>{version.error}</Empty><a class="button primary" href="#experiences">Experiences</a></section> : <div class="wrap"><Waiting rows={5} /></div>}</>;
  const { about, html, sha } = version.data, name = info.data?.repo || repo;
  const courses = users.data?.courses.filter(card => card.dependencies?.[name]) || [];
  if (tab === 'edit') return <><Top me={me} path={path} /><Create me={me} from={version.data} key={sha} /></>;

  return <>
    <Top me={me} path={path}><Tabs repo={repo} id="" tab={tab} info={info.data} first="Experience" /></Top>
    <section class="wrap">{tab === 'course' ? <>
      <header class="title">
        <Stamp name={about.stamp} />
        <div><h1 id="entry-title" tabIndex={-1}>{about.title}</h1>
          <p><Hare login={owner} /><Name login={owner} />{info.data?.forkOf && <small>forked from {info.data.forkOf}</small>}</p></div>
        {info.data && <div class="actions">
          <Act run={() => act(me, async () => {
            const { repo: fork } = await api<{ repo: string }>('repos/' + repo + '/fork', 'POST');
            location.hash = courseLink(fork, '');
          })}><Icon name="fork" />Fork <b>{info.data.forks}</b></Act>
          <Star me={me} info={info.data} set={info.set} />
        </div>}
      </header>
      <div class="columns">
        <div>
          <div class="bar"><p class="facts">{count(about.steps.length, 'example')}</p><div class="actions">
            <a class="button" href={courseLink(repo, '', 'edit')}><Icon name="pencil" />Edit</a>
            <button type="button" class="button primary" id="use" onClick={() => setUsing(true)}>Use in a course</button></div></div>
          <article class="box lesson" aria-label="Example"><Example about={about} source={async () => { await LeporoCourses.keep(name, sha, html); return html; }} /></article>
        </div>
        <aside>
          <section><h2>About</h2>{about.summary && <p>{about.summary}</p>}
            <p class="note"><a href={github + '/blob/' + sha + '/experience.html'}>{sha.slice(0, 7)}</a>{info.data && ' · updated ' + ago(info.data.updatedAt)}</p></section>
          <section><h2>Used by <b>{courses.length}</b></h2>{courses.length ? <ul class="plain">{courses.map(card =>
            <li key={card.repo + card.id}><Hare login={card.owner.login} /><a href={courseLink(card.repo, card.id)}>{card.title}</a></li>)}</ul> : <p class="note">No course yet.</p>}</section>
          {info.data && <section><h2>Contributors <b>{info.data.people.length}</b></h2><Standing people={info.data.people.map(p => p.login)} /></section>}
        </aside>
      </div>
    </> : tab === 'pulls' ? item ? <PullView key={item} repo={repo} id="" title={about.title} number={item} me={me} done={reload} /> : <Pulls repo={repo} id="" open={info.data?.pulls} />
      : tab === 'topics' ? item === 'new' ? <NewTopic repo={repo} id="" me={me} /> : item ? <TopicView key={item} repo={repo} number={item} me={me} /> : <Topics repo={repo} id="" open={info.data?.topics} />
      : history.error ? <Empty>{history.error}</Empty> : !history.data ? <Waiting /> : <History repo={repo} id="" commits={history.data.commits} />}
    </section>
    {using && <UseDialog repo={name} sha={sha} about={about} close={() => setUsing(false)} />}
  </>;
}

/* Adds the example lesson to a local copy and pins this commit. The author edits it from there. */
function UseDialog({ repo, sha, about, close }: { repo: string; sha: string; about: Shared; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [saved] = useState(() => copies().saved);
  const [into, setInto] = useState(saved[0]?.course || ''), [name, setName] = useState(''), [title, setTitle] = useState(about.title);
  useLayoutEffect(() => { dialog.current!.showModal(); }, []);
  const course = saved.find(copy => copy.course === into), pin = course?.courses[into].dependencies?.[repo];
  const others = course && pin && pin !== sha ? lessonIds(course).filter(key => course.lessons[key].experience === repo).length : 0;
  return <dialog ref={dialog} id="use-dialog" aria-labelledby="use-title" onClose={close}>
    <header><h2 id="use-title">Use in a course</h2>
      <button type="button" class="close" aria-label="Close" onClick={() => dialog.current!.close()}><Icon name="close" /></button></header>
    <label for="into">Course</label>
    <select id="into" value={into} onChange={e => setInto(e.currentTarget.value)}>
      {saved.map(copy => <option value={copy.course} key={copy.course}>{copy.courses[copy.course].title}</option>)}
      <option value="">New course</option></select>
    {!course && <><label for="course-name">Course title</label>
      <input id="course-name" type="text" maxLength={120} value={name} onInput={e => setName(e.currentTarget.value)} /></>}
    <label for="lesson-name">Lesson title</label>
    <input id="lesson-name" type="text" maxLength={120} value={title} onInput={e => setTitle(e.currentTarget.value)} />
    {others > 0 && <p class="note">{count(others, 'lesson')} in this course will move to this version too.</p>}
    <div class="actions"><Act class="button primary" disabled={!title.trim() || !course && !name.trim()} run={async () => {
      const id = course ? into : freeId(name, key => key in LEPORO_LIBRARY.courses || localStorage.getItem(LeporoCourses.key(key)) !== null);
      const next: Copy = course ? structuredClone(course) : { format: 'leporo-course/1', course: id, lessons: {},
        courses: { [id]: { title: name.trim(), units: [id] } }, units: { [id]: { title: name.trim(), lessons: [] } } };
      const lesson = freeId(title, key => key === 'catalog' || key in next.lessons);
      next.lessons[lesson] = { title: title.trim(), stamp: about.stamp, experience: repo, steps: about.steps, held: about.held };
      next.units[next.courses[id].units.at(-1)!].lessons.push(lesson);
      next.courses[id].dependencies = { ...next.courses[id].dependencies, [repo]: sha };
      LeporoCourses.saveCopy(next, course);
      location.assign('community.html?copy=' + id + '#lessons/' + lesson);
    }}>Add lesson</Act></div>
  </dialog>;
}

const contract = `Write two files for a Leporo experience, a new kind of exercise that any course can use.

experience.html is one self-contained page of up to 1 MB. It runs in a closed frame with no network, storage, cookies, workers or nested frames, so put styles, scripts and images inside it. Draw only the activity. Leporo shows the title, the instructions, the solution and the buttons around it.

Call leporo.start(({ data, check, draft }) => { ... }) once. "data" is the JSON object of the exercise, "draft" is the last saved value or undefined, and "check" is true in the independent check, where you must not show hints.
Call leporo.save(value) when the learner changes something, and leporo.finish(passed, value) with true or false when they answer. Values are JSON of up to 8 KB. In practice the learner can finish again after a miss.
Leporo can also help, outside the page. Await leporo.can('judge' | 'listen' | 'speak') first, and work without it when it is false. leporo.speak(text, lang) reads up to 400 characters aloud. leporo.listen() returns what the learner says, in writing. leporo.judge(points, answer) returns { points: [{ met, quote }], question }. Call them from a click and show error.message when they fail.

Read everything that changes between exercises from "data", so an author can write new ones without touching the page. Make it work with a keyboard, a screen reader, touch and a 300 px wide screen. Respect prefers-reduced-motion.

experience.json describes it and carries one example lesson. Keep "held" different from every step. Start from this example.
`;

/** Writes an experience next to its running preview. With `from` it proposes a change to a published one. */
export function Create({ me, from }: { me: Me | null; from?: Version }) {
  const start = from?.about || template.about, key = 'experience.' + (from ? from.repo + '.' + from.sha : 'new') + '.';
  const [title, setTitle] = useText(key + 'title', start.title), [summary, setSummary] = useText(key + 'summary', start.summary || '');
  const [stamp, setStamp] = useText(key + 'stamp', start.stamp || '');
  const [html, setHtml] = useText(key + 'html', from?.html || template.html);
  const [lesson, setLesson] = useText(key + 'lesson', JSON.stringify({ steps: start.steps, held: start.held }, null, 2));
  const [name, setName] = useText(key + 'name'), [change, setChange] = useText(key + 'change', 'Improve ' + start.title), [why, setWhy] = useText(key + 'why');
  const [file, show] = useState<'page' | 'lesson'>('page');
  const [idea, setIdea] = useState('');
  const repo = from?.repo || 'you/new';
  function read(): Shared | undefined {
    try {
      const { steps, held, ...rest } = JSON.parse(lesson);
      const about = { format: 'leporo-experience/1', title: title.trim(), summary: summary.trim() || undefined, stamp: stamp || undefined, steps, held };
      return !Object.keys(rest).length && LeporoCourses.shared(JSON.parse(JSON.stringify(about)), repo) ? JSON.parse(JSON.stringify(about)) : undefined;
    } catch { return undefined; }
  }
  const about = read(), ready = about && html.trim() && html.length <= LeporoCourses.maxPage;
  // The preview restarts when the author stops typing.
  const [live, setLive] = useState({ html, about });
  useEffect(() => { const timer = setTimeout(() => setLive(old => ({ html, about: about || old.about })), 500); return () => clearTimeout(timer); }, [html, lesson, title]);
  const id = name || freeId(title, () => false);
  const same = !!from && html === from.html && JSON.stringify(about) === JSON.stringify(from.about);
  const agent = contract + '\n' + JSON.stringify(about || start, null, 2) + '\n\n' + (from ? 'This is the current experience.html. Ask me what to change.\n\n' + html
    : idea.trim() ? 'The experience: ' + idea.trim() : 'Ask me what the learner should do before you write it.');

  return <section class="wrap create">
    <h1>{from ? 'Edit ' + from.about.title : 'Create a new experience'}</h1>
    {!from && <div class="idea"><label for="idea">What should the learner do?</label>
      <div class="bar"><input id="idea" type="text" maxLength={240} placeholder="Tune a guitar string by ear" value={idea} onInput={e => setIdea(e.currentTarget.value)} />
        <CopyButton text={agent}>Copy for your agent</CopyButton></div></div>}
    <div class="columns">
      <div class="box">
        <div class="head filter" role="group" aria-label="File">
          <button type="button" aria-pressed={file === 'page'} onClick={() => show('page')}>experience.html</button>
          <button type="button" aria-pressed={file === 'lesson'} onClick={() => show('lesson')}>Example</button>
          <label class="button upload">Open<input type="file" aria-label={'Open ' + (file === 'page' ? 'an HTML file' : 'a JSON file')} accept={file === 'page' ? '.html,text/html' : '.json,application/json'} onChange={async e => {
            const input = e.currentTarget, text = await input.files?.[0]?.text();
            input.value = '';
            if (text === undefined) return;
            if (file === 'page') return setHtml(text);
            try {
              // A whole experience.json also carries the title and the summary.
              const { steps, held, title, summary, stamp } = JSON.parse(text);
              setLesson(JSON.stringify({ steps, held }, null, 2));
              if (title) { setTitle(title); setSummary(summary || ''); setStamp(stamp || ''); }
            } catch { setLesson(text); }
          }} /></label>
        </div>
        <textarea class="code" aria-label={file === 'page' ? 'experience.html' : 'Example lesson'} spellcheck={false} value={file === 'page' ? html : lesson}
          onInput={e => (file === 'page' ? setHtml : setLesson)(e.currentTarget.value)} />
        {!about && <p class="problem" role="alert">{title.trim() ? 'The example needs “steps” and a different “held”, each with type, title, body, data and solution.' : 'Write a title.'}</p>}
        {html.length > LeporoCourses.maxPage && <p class="problem" role="alert">Keep the page under 1 MB.</p>}
      </div>
      <div class="side">
        <article class="box lesson" aria-label="Preview">{live.about && <Example about={live.about} source={from && live.html === from.html ? async () => from.html : live.html} />}</article>
        <div class="box body form">
          <label for="title">Title</label><input id="title" type="text" maxLength={80} value={title} onInput={e => setTitle(e.currentTarget.value)} />
          <label for="summary">What is it for?</label><input id="summary" type="text" maxLength={200} value={summary} onInput={e => setSummary(e.currentTarget.value)} />
          <label for="stamp">Subject</label><select id="stamp" value={stamp} onChange={e => setStamp(e.currentTarget.value)}>
            <option value="">Any</option><option value="mathematics">Mathematics</option><option value="languages">Languages</option><option value="code">Code</option></select>
          {from ? <><label for="change">Your change</label><input id="change" type="text" maxLength={120} value={change} onInput={e => setChange(e.currentTarget.value)} />
            <label for="why">What does it improve?</label><textarea id="why" rows={2} maxLength={2000} value={why} onInput={e => setWhy(e.currentTarget.value)} />
            <Act class="button primary" disabled={!ready || same || !change.trim()} run={() => act(me!, async () => {
              const made = await api<{ number: number }>('repos/' + from.repo + '/experience', 'POST', { sha: from.sha, about, html, title: change.trim(), body: why.trim() });
              for (const clear of [() => setTitle(start.title), () => setSummary(start.summary || ''), () => setStamp(start.stamp || ''), () => setHtml(from.html),
                () => setLesson(JSON.stringify({ steps: start.steps, held: start.held }, null, 2)), () => setWhy('')]) clear();
              location.hash = courseLink(from.repo, '', 'pulls', made.number);
            })}>{me?.person ? 'Open pull request' : 'Sign in with GitHub to propose it'}</Act></>
          : <><label for="repo-name">Repository name</label>
            <div class="repo-name"><span>{me?.person ? me.person.login : 'you'}</span><i>/</i>
              <input id="repo-name" type="text" maxLength={80} value={id} pattern="[a-z0-9]+(-[a-z0-9]+)*" onInput={e => setName(e.currentTarget.value)} /></div>
            <p class="note">Public, MIT license.</p>
            {me ? <Act class="button primary" disabled={!ready || !LeporoCourses.slug(id)} run={() => act(me, async () => {
              const made = await api<{ repo: string }>('experiences', 'POST', { name: id, about, html });
              location.hash = courseLink(made.repo, '');
            })}>{me.person ? 'Publish experience' : 'Sign in with GitHub to publish'}</Act>
              : <><p class="note">Publishing needs Leporo Cloud. You can also add both files to a public repository with the topic <code>leporo-experience</code>.</p>
                <div class="actions">{([['experience.html', html], ['experience.json', JSON.stringify(about, null, 2) + '\n']] as const).map(([file, text]) =>
                  <a class="button" key={file} download={file} href={'data:text/plain;charset=utf-8,' + encodeURIComponent(text)}>{file}</a>)}</div></>}</>}
        </div>
      </div>
    </div>
  </section>;
}
