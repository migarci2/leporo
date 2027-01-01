import type { ComponentChildren } from 'preact';
import { act, api, count, official, type Comment, type Copy, type Me, type PullDetail, type Step } from './api';
import { Hare, Standing } from './Hare';
import { Icon } from './Icon';
import { courseLink, read } from './route';
import { Act, Conversation, Empty, Exercise, Name, State, useLoad, useText, Waiting } from './ui';

interface Change { lesson: string; title: string; name: string; before?: Step; after?: Step }

function compare(before: Copy | undefined, after: Copy | undefined) {
  const changes: Change[] = [];
  for (const id of new Set([...Object.keys(before?.lessons || {}), ...Object.keys(after?.lessons || {})])) {
    const a = before?.lessons[id], b = after?.lessons[id];
    let number = 0;
    for (let i = 0; i < 13; i++) {
      const left = a && (i < 12 ? a.steps[i] : a.held), right = b && (i < 12 ? b.steps[i] : b.held);
      if ((right || left)!.type === 'question' && i < 12) number++;
      if (JSON.stringify(left) === JSON.stringify(right)) continue;
      const name = i === 12 ? 'Independent check' : (right || left)!.type === 'question' ? 'Exercise ' + number : (right || left)!.title || 'Method';
      changes.push({ lesson: id, title: (b || a)!.title, name, before: left, after: right });
    }
  }
  return changes;
}
const outline = (course?: Copy) => course ? [course.courses[course.course].title, course.courses[course.course].summary || '',
  ...course.courses[course.course].units.flatMap(u => [course.units[u].title, ...course.units[u].lessons.map(l => '· ' + course.lessons[l].title)])] : [];

/* The change as a learner would meet it. Both versions can be answered. */
function ChangeView({ change }: { change: Change }) {
  return <article class="box change">
    <h3 class="head">{change.title}<i>/</i>{change.name}</h3>
    <div class="versions">
      {change.before && <section aria-label="Before" class="before"><h4>− Before</h4><Exercise step={change.before} other={change.after} old /></section>}
      {change.after && <section aria-label="Proposed" class="after"><h4>+ {change.before ? 'Proposed' : 'New'}</h4>
        <Exercise step={change.after} other={change.before} /></section>}
    </div>
  </article>;
}

export function PullView({ repo, id, title, number, me, done }: { repo: string; id: string; title: string; number: string; me: Me; done: () => void }) {
  const path = 'repos/' + repo + '/pulls/' + number;
  const { data, error, set, reload } = useLoad(() => api<PullDetail>(path), [path]);
  const changes = useLoad(async () => {
    if (!data) return undefined;
    // A course can be new on one side only.
    const load = (side: { repo: string; sha: string }) => api<{ course: Copy }>('repos/' + side.repo + '/courses/' + id + '?ref=' + side.sha)
      .then(answer => answer.course, problem => { if (problem.code === 'missing') return undefined; throw problem; });
    const [before, after] = await Promise.all([load(data.base), load(data.head)]);
    return { steps: compare(before, after), outline: [outline(before), outline(after)] };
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
  const elsewhere = repo === official ? pull.files?.map(file => read('#lessons/' + file.replace(/^examples\/|\.json$/g, ''))).find(route => route.page === 'course') : undefined;
  const total = changes.data && count(changes.data.steps.length + Number(moved), 'change');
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
            <section key={i} class={i ? 'after' : 'before'}><h4>{i ? '+ Proposed' : '− Before'}</h4>{lines.filter(Boolean).map((line, j) =>
              <p key={j}>{changes.data!.outline[1 - i].includes(line) ? line : <mark>{line}</mark>}</p>)}</section>)}</div></article>}
          {changes.data.steps.map(change => <ChangeView key={change.lesson + change.name} change={change} />)}
          {!moved && !changes.data.steps.length && <Empty>{elsewhere?.page === 'course'
            ? <>This request changes <a href={courseLink(repo, elsewhere.id, 'pulls', number)}>{LEPORO_LIBRARY.courses[elsewhere.id].title}</a>.</>
            : <>This request doesn’t change this course. <a href={'https://github.com/' + repo + '/pull/' + number}>Read it on GitHub</a></>}</Empty>}
        </section>}
        <Conversation items={conversation} />
        {open && data.canMerge && !pull.draft && <div class={'box merge ' + (data.mergeable === false ? 'blocked' : 'ready')}>
          <p><span class="badge"><Icon name="merged" /></span><strong>{data.mergeable === false ? 'This change conflicts with the course' : 'No conflicts with the course'}</strong></p>
          <Act class="button primary" disabled={data.mergeable === false} run={() => act(me, async () => {
            await api(path + '/merge', 'POST', { sha: data.head.sha });
            reload(); done();
          })}>Merge pull request</Act>
        </div>}
        {pull.state !== 'closed' && <Reply me={me} label="Comment" text={text} set={setText}>
          {open && !own && <>
            <Act disabled={!text.trim()} run={review('changes')}>Request changes</Act>
            <Act run={review('approve')}>Approve</Act>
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
