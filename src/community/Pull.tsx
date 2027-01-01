import { Icon } from '../Icon';
import type { ComponentChildren } from 'preact';
import { act, api, count, official, type Comment, type Copy, type Lesson, type Me, type Move, type PullDetail, type Step, type Version } from './api';
import { Hare, Standing } from './Hare';
import { sourceOf } from './Lesson';
import { courseLink, read } from './route';
import { Act, Conversation, Empty, Exercise, Name, State, Sure, useLoad, useText, Waiting } from './ui';

type Source = string | (() => Promise<string>);
interface Change { lesson: string; title: string; name: string; before?: Step; after?: Step; lessons: (Lesson | undefined)[]; sources: (Source | undefined)[] }

function compare(before: Copy | undefined, after: Copy | undefined) {
  const changes: Change[] = [];
  for (const id of new Set([...Object.keys(before?.lessons || {}), ...Object.keys(after?.lessons || {})])) {
    const a = before?.lessons[id], b = after?.lessons[id];
    const add = (name: string, left?: Step, right?: Step) => {
      if (JSON.stringify(left) === JSON.stringify(right)) return;
      const sources = [left && sourceOf(before!, id, left), right && sourceOf(after!, id, right)];
      changes.push({ lesson: id, title: (b || a)!.title, name, before: left, after: right, lessons: [a, b], sources });
    };
    let number = 0;
    for (let i = 0; i < Math.max(a?.steps.length ?? 0, b?.steps.length ?? 0); i++) {
      const left = a?.steps[i], right = b?.steps[i], step = (right || left)!;
      const graded = LeporoCourses.experience((right ? b : a)!, step).graded(step);
      if (graded) number++;
      add(graded ? 'Exercise ' + number : step.title || 'Method', left, right);
    }
    add('Independent check', a?.held, b?.held);
    for (let i = 0; i < Math.max(a?.reviews?.length ?? 0, b?.reviews?.length ?? 0); i++) add('Review ' + (i + 1), a?.reviews?.[i], b?.reviews?.[i]);
  }
  return changes;
}
const after = ({ lessons }: Copy, id: string) => lessons[id].requires ? ', after ' + lessons[id].requires.map(key => lessons[key].title).join(', ') : '';
const outline = (course?: Copy) => course ? [course.courses[course.course].title, course.courses[course.course].summary || '',
  ...course.courses[course.course].units.flatMap(u => [course.units[u].title, ...course.units[u].lessons.map(l => '· ' + course.lessons[l].title + after(course, l))])] : [];

/* The change as a learner would meet it. Both versions can be answered. */
function ChangeView({ change }: { change: Change }) {
  return <article class="box change">
    <h3 class="head">{change.title}<i>/</i>{change.name}</h3>
    <div class="versions">
      {change.before && <section aria-label="Before" class="before"><h4><Icon name="minus" /> Before</h4><Exercise step={change.before} lesson={change.lessons[0]} other={change.after} old source={change.sources[0]} /></section>}
      {change.after && <section aria-label="Proposed" class="after"><h4><Icon name="plus" /> {change.before ? 'Proposed' : 'New'}</h4>
        <Exercise step={change.after} lesson={change.lessons[1]} other={change.before} source={change.sources[1]} /></section>}
    </div>
  </article>;
}

/** A course that moves to other code. The commit matters more than any text, so each one says whether its owner accepted it. */
const checked = (moves: Move[]) => Promise.all(moves.map(async move => ({
  ...move, accepted: !move.to || await api<Version>('repos/' + move.repo + '/experience?ref=' + move.to).then(version => version.accepted, () => false)
})));
const MoveView = ({ items, id }: { items: Awaited<ReturnType<typeof checked>>; id: string }) => <article class="box change"><h3 class="head">Dependencies</h3>
  <ul class="plain body">{items.map(({ course, title, repo, from, to, accepted }) => <li key={course + repo} class="move"><Icon name="play" /><a href={courseLink(repo, '')}>{repo}</a>
    <small>{from ? from.slice(0, 7) : 'new'} <Icon name="right" /> {to ? <a href={'https://github.com/' + repo + '/blob/' + to + '/experience.html'}>{to.slice(0, 7)}</a> : 'removed'}{course !== id && ' in ' + title}</small>
    {!accepted && <p class="problem" role="alert">This code isn’t part of {repo}. Don’t merge it unless you know where it comes from.</p>}</li>)}</ul></article>;

/** Merging takes every file of a request, so the ones without a preview are named too. */
const Others = ({ files, href }: { files: string[]; href: string }) => <article class="box change"><h3 class="head">Other files</h3>
  <ul class="plain body">{files.slice(0, 50).map(file => <li key={file}><a href={href}>{file}</a></li>)}
    {files.length > 50 && <li><a href={href}>{files.length - 50} more on GitHub</a></li>}</ul></article>;

/** The lines between the common start and the common end of two files. */
function lines(a: string, b: string) {
  const left = a.split('\n'), right = b.split('\n');
  let top = 0, end = 0;
  while (top < left.length && top < right.length && left[top] === right[top]) top++;
  while (end < left.length - top && end < right.length - top && left.at(-1 - end) === right.at(-1 - end)) end++;
  return [left, right].map(side => side.slice(top, side.length - end));
}
function ExperienceChange({ versions: [before, after], files }: { versions: [Version, Version]; files: string }) {
  const data = (version: Version) => JSON.stringify(version.about, null, 2), code = lines(before.html, after.html), about = lines(data(before), data(after));
  return <>
    <article class="box change"><h3 class="head">{after.about.title}</h3><div class="versions">{[before, after].map((version, i) =>
      <section key={i} aria-label={i ? 'Proposed' : 'Before'} class={i ? 'after' : 'before'}><h4><Icon name={i ? 'plus' : 'minus'} /> {i ? 'Proposed' : 'Before'}</h4>
        <Exercise step={version.about.steps[0]} source={async () => version.html} /></section>)}</div></article>
    {[['experience.html', code], ['experience.json', about]].map(([name, sides]) => (sides as string[][]).some(side => side.length) &&
      <article class="box change" key={String(name)}><h3 class="head">{String(name)}</h3><div class="versions">{(sides as string[][]).map((side, i) =>
        <section key={i} class={i ? 'after' : 'before'}><h4><Icon name={i ? 'plus' : 'minus'} /> {i ? 'Proposed' : 'Before'}</h4><pre tabIndex={0}>{side.slice(0, 400).join('\n') || ' '}</pre>
          {side.length > 400 && <p><a href={files}>{side.length - 400} more lines on GitHub</a></p>}</section>)}</div></article>)}
  </>;
}

export function PullView({ repo, id, title, number, me, done }: { repo: string; id: string; title: string; number: string; me: Me; done: () => void }) {
  const path = 'repos/' + repo + '/pulls/' + number;
  const { data, error, set, reload } = useLoad(() => api<PullDetail>(path), [path]);
  const changes = useLoad(async () => {
    if (!data) return undefined;
    // A course can be new on one side only.
    const load = (side: { repo: string; sha: string }) => api<{ course: Copy }>('repos/' + side.repo + '/courses/' + id + '?ref=' + side.sha)
      .then(answer => answer.course, problem => { if (problem.code === 'missing') return undefined; throw problem; });
    if (!id) {
      const versions = await Promise.all([data.base, data.head].map(side => api<Version>('repos/' + side.repo + '/experience?ref=' + side.sha)));
      return { steps: [], outline: [[], []] as string[][], moves: [], versions: versions as [Version, Version], shown: ['experience.html', 'experience.json'] };
    }
    if (!data.moves) throw new Error('This request leaves a catalog that Leporo can’t read.');
    const [before, after, moves] = await Promise.all([load(data.base), load(data.head), checked(data.moves)]);
    return { steps: compare(before, after), outline: [outline(before), outline(after)], moves, versions: undefined,
      shown: [before, after].flatMap(course => Object.keys(course?.lessons || {}).map(lesson => 'examples/' + lesson + '.json')) };
  }, [data?.base.sha, data?.head.sha]);
  const [text, setText] = useText(path);
  if (error && !data) return <Empty>{error}</Empty>;
  if (!data) return <Waiting rows={5} />;
  const { pull, conversation } = data, open = pull.state === 'open', own = me.person?.login === pull.author.login;
  const add = (comment: Comment) => { set({ ...data, conversation: [...conversation, comment] }); setText(''); };
  const review = (verdict: 'approve' | 'changes') => () => act(me, async () =>
    add((await api<{ comment: Comment }>(path + '/reviews', 'POST', { verdict, body: text.trim(), sha: data.head.sha })).comment));
  const moved = changes.data && JSON.stringify(changes.data.outline[0]) !== JSON.stringify(changes.data.outline[1]);

  // Courses in one repository share its requests. Point at the course this one belongs to.
  const elsewhere = id && repo === official ? pull.files?.map(file => read('#lessons/' + file.replace(/^examples\/|\.json$/g, ''))).find(route => route.page === 'course') : undefined;
  const total = changes.data && (changes.data.versions ? 'a change' : count(changes.data.steps.length + changes.data.moves.length + Number(moved), 'change'));
  const others = changes.data && pull.files?.filter(file => !changes.data!.shown.includes(file)) || [], files = 'https://github.com/' + repo + '/pull/' + number + '/files';
  const reviews = new Map(conversation.filter(item => item.review && item.review !== 'comment').map(item => [item.author.login, item.review]));

  return <div class="pull">
    <header class="subject">
      <h1>{pull.title} <span>#{pull.number}</span></h1>
      <p class="byline"><State value={pull.draft && open ? 'draft' : pull.state} />
        {open ? <span><Name login={pull.author.login} /> wants to merge {total} into <a href={courseLink(repo, id)}>{title}</a></span>
          : <span>{total} by <Name login={pull.author.login} /></span>}</p>
      <Standing people={[pull.author.login, ...conversation.map(item => item.author.login)]} />
    </header>
    <div class="columns">
      <div>
        <Conversation items={[{ id: 0, author: pull.author, body: pull.body, at: pull.createdAt }]} />
        {changes.error ? <Empty>{changes.error}</Empty> : !changes.data ? <Waiting /> : <section class="changes" aria-label="Changes">
          {moved && <article class="box change"><h3 class="head">Syllabus</h3><div class="versions">{changes.data.outline.map((lines, i) =>
            <section key={i} class={i ? 'after' : 'before'}><h4><Icon name={i ? 'plus' : 'minus'} /> {i ? 'Proposed' : 'Before'}</h4>{lines.filter(Boolean).map((line, j) =>
              <p key={j}>{changes.data!.outline[1 - i].includes(line) ? line : <mark>{line}</mark>}</p>)}</section>)}</div></article>}
          {changes.data.versions && <ExperienceChange versions={changes.data.versions} files={files} />}
          {changes.data.moves.length > 0 && <MoveView items={changes.data.moves} id={id} />}
          {changes.data.steps.map(change => <ChangeView key={change.lesson + change.name} change={change} />)}
          {!moved && !changes.data.steps.length && !changes.data.moves.length && !changes.data.versions && <Empty>{elsewhere?.page === 'course'
            ? <>This request changes <a href={courseLink(repo, elsewhere.id, 'pulls', number)}>{LEPORO_LIBRARY.courses[elsewhere.id].title}</a>.</>
            : <>This request doesn’t change this course. <a href={'https://github.com/' + repo + '/pull/' + number}>Read it on GitHub</a></>}</Empty>}
          {others.length > 0 && <Others files={others} href={files} />}
        </section>}
        <Conversation items={conversation} />
        {open && data.canMerge && !pull.draft && <div class={'box merge ' + (data.mergeable === false ? 'blocked' : 'ready')}>
          <p><span class="badge"><Icon name="merged" /></span><strong>{data.mergeable === false ? 'This change has conflicts' : 'No conflicts'}</strong></p>
          <Sure label="Merge pull request" title={'Merge “' + pull.title + '” into ' + title + '?'} class="button primary" disabled={data.mergeable === false || !changes.data}
            run={() => act(me, async () => {
              await api(path + '/merge', 'POST', { sha: data.head.sha });
              reload(); done();
            })} />
        </div>}
        {pull.state !== 'closed' && <Reply me={me} label="Comment" text={text} set={setText}>
          {open && !own && <>
            <Act disabled={!text.trim()} run={review('changes')}>Request changes</Act>
            <Sure label="Approve" title={'Approve “' + pull.title + '”?'} disabled={!changes.data} run={review('approve')} />
          </>}
          <Act class="button primary" disabled={!text.trim()} run={() => act(me, async () =>
            add((await api<{ comment: Comment }>(path + '/comments', 'POST', { body: text.trim() })).comment))}>Comment</Act>
        </Reply>}
      </div>
      <aside><section><h2>Reviewers</h2>
        {reviews.size ? <ul class="plain people">{[...reviews].map(([login, verdict]) => <li key={login} class={verdict}>
          <Hare login={login} /><Name login={login} /><Icon name={verdict === 'approved' ? 'check' : 'pencil'} /></li>)}</ul> : <p>No reviews yet</p>}
      </section></aside>
    </div>
  </div>;
}

export function Reply({ me, label, text, set, children }: { me: Me; label: string; text: string; set: (text: string) => void; children: ComponentChildren }) {
  return <div class="said reply">
    {me.person ? <Hare login={me.person.login} size={3} /> : <span />}
    <div class="box">
      <label class="head" for="reply">{label}</label>
      <textarea id="reply" rows={4} maxLength={5000} value={text} onInput={e => set(e.currentTarget.value)} />
      <div class="actions">{children}</div>
    </div>
  </div>;
}
