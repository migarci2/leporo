import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { lessonIds } from '../app/model';
import { act, ago, api, count, official, type Commit, type Copy, type Me, type Pull, type Repo, type Topic } from './api';
import { CloneDialog, draftFor, Editor, type Target } from './Editor';
import { Avatar } from './Hare';
import { Icon, type IconName } from './Icon';
import { LessonPanel } from './Lesson';
import { PullView } from './Pull';
import { courseLink, personLink, type Route } from './route';
import { NewTopic, TopicView } from './Topic';
import { Act, Empty, Name, StateIcon, Top, useLoad, useTitle, Waiting } from './ui';

export function Star({ me, info, set }: { me: Me; info: Repo; set: (info: Repo) => void }) {
  return <Act class="button star" pressed={info.starred} run={() => act(me, async () => {
    const next = await api<Pick<Repo, 'starred' | 'stars'>>('repos/' + info.repo + '/star', info.starred ? 'DELETE' : 'PUT');
    set({ ...info, ...next });
  })}><Icon name={info.starred ? 'starred' : 'star'} />{info.starred ? 'Starred' : 'Star'} <b>{info.stars}</b></Act>;
}

/** Lessons are shared. Other courses in the library that teach this one too. */
const sharedBy = (id: string, lesson: string) => Object.entries(LEPORO_LIBRARY.courses)
  .filter(([other, course]) => other !== id && course.units.some(unit => LEPORO_LIBRARY.units[unit].lessons.includes(lesson)))
  .map(([other, course]) => ({ id: other, title: course.title }));

export function CourseView({ route, me, copy, portable }: {
  route: Extract<Route, { page: 'course' }>; me: Me | null; copy?: Copy; portable: boolean;
}) {
  const { repo, id, tab, item } = route;
  const builtin = repo === official && Object.hasOwn(LEPORO_LIBRARY.courses, id) ? LeporoCourses.pack(LEPORO_LIBRARY, id) : undefined;
  const live = !!me && !copy && !portable;
  const info = useLoad(() => live ? api<Repo>('repos/' + repo) : Promise.resolve(undefined), [repo, live]);
  const loaded = useLoad(async () => {
    if (!live) return undefined;
    const answer = await api<{ sha: string; course: Copy }>('repos/' + repo + '/courses/' + id);
    return { sha: answer.sha, course: LeporoCourses.parse(JSON.stringify(answer.course)) };
  }, [repo, id, live]);
  const history = useLoad(() => live ? api<{ commits: Commit[] }>('repos/' + repo + '/history') : Promise.resolve(undefined), [repo, live]);
  const [mine, setMine] = useState(copy);
  const course = mine || loaded.data?.course || builtin;
  const [editing, setEditing] = useState<Target>();
  const [cloning, setCloning] = useState(false);
  const lessons = course ? lessonIds(course) : [];
  const at = Math.max(0, lessons.indexOf(route.lesson || ''));
  const meta = course?.courses[id];
  useTitle(meta?.title);

  // A draft written before signing in is waiting in this tab. Put the person back where they were.
  useEffect(() => {
    if (!course || !loaded.data || !me?.person || editing || !sessionStorage.getItem('leporo.resume')) return;
    sessionStorage.removeItem('leporo.resume');
    for (const lesson of lessons) for (const [step, value] of course.lessons[lesson].steps.entries()) {
      const target = { repo, sha: loaded.data.sha, course, lesson, step };
      if (value.type === 'question' && draftFor(target)) return setEditing(target);
    }
  }, [loaded.data, me]);

  const owner = repo.split('/')[0];
  if (!course || !meta) {
    const lost = loaded.error || !live;
    return <><Top me={me} />{lost ? <section class="wrap narrow"><h1>Course not found</h1>
      <Empty>{loaded.error || 'Check the link or look for it in Discover.'}</Empty><a class="button primary" href="#">Discover</a></section>
      : <div class="wrap"><Waiting rows={5} /></div>}</>;
  }
  const people = info.data?.people.map(p => p.login) || [owner];
  const practice = (key: string) => course.lessons[key].steps.filter(s => s.type === 'question').length;
  const exercises = lessons.reduce((n, key) => n + practice(key), 0);
  const study = copy ? 'app.html?copy=' + id : repo === official ? 'app.html?course=' + id
    : 'app.html?' + new URLSearchParams({ repo, course: id, ...(loaded.data && { ref: loaded.data.sha }) });
  const github = 'https://github.com/' + repo;
  const base = (...rest: string[]) => courseLink(repo, id, ...rest);
  const commits = history.data?.commits || [];
  const last = (key: string) => commits.find(commit => commit.lessons.includes(key));
  const main = tab === 'course' || !live, lesson = lessons[at];
  const link = (name: '' | 'pulls' | 'topics' | 'history', icon: IconName, label: string, n?: number, outside?: string) =>
    <a href={live || !name ? base(...(name ? [name] : [])) : outside} aria-current={(main ? '' : tab) === name ? 'page' : undefined}>
      <Icon name={icon} />{label}{!!n && <b>{n}</b>}</a>;
  const panel = (head: ComponentChildren) => <LessonPanel course={course} id={lesson} head={head} also={builtin && !copy ? sharedBy(id, lesson) : []}
    href={copy || repo === official ? 'lesson.html?lesson=' + lesson + '&from=' + (copy ? 'copy/' : 'courses/') + id : study}
    edit={step => setEditing({ repo, sha: loaded.data?.sha, course, lesson, step })} />;
  const Latest = ({ commit }: { commit: Commit }) => <div class="head latest">
    <Avatar login={commit.author.login} /><Name login={commit.author.login} /><span class="title">{commit.title}</span>
    <small><a href={github + '/commit/' + commit.sha}>{commit.sha.slice(0, 7)}</a> · {ago(commit.at)}</small>
    <a class="quiet" href={base('history')}><Icon name="history" /><span>History</span></a>
  </div>;

  return <>
    <Top me={me} path={<><i>/</i>{!copy && <><a href={personLink(owner)}>{owner}</a><i>/</i></>}<a href={base()}><strong>{meta.title}</strong></a></>}>
      {!copy && !portable && <nav class="tabs" aria-label="Course">
        {link('', 'book', 'Course')}
        {link('pulls', 'pull', 'Pull requests', info.data?.pulls, 'app.html?' + new URLSearchParams({ changes: repo, course: id }))}
        {link('topics', 'discussion', 'Discussions', info.data?.topics, github + '/issues')}
        {link('history', 'history', 'History', undefined, github + '/commits/HEAD/examples')}
      </nav>}
    </Top>
    <section class="wrap">
      {main && route.lesson ? <div class="reading">
        <nav class="tree" aria-label="Lessons">{meta.units.map(unit => <section key={unit}>
          <h3><Icon name="folder" />{course.units[unit].title}</h3>
          {course.units[unit].lessons.map(key => <a key={key} href={base(key)} aria-current={key === lesson ? 'true' : undefined}>
            <Icon name="file" />{course.lessons[key].title}</a>)}
        </section>)}</nav>
        <div>
          <h1 class="crumbs"><a href={base()}>{meta.title}</a><i>/</i><span id="lesson-title" tabIndex={-1}>{course.lessons[lesson].title}</span></h1>
          {last(lesson) && <div class="box"><Latest commit={last(lesson)!} /></div>}
          {panel(<span>{count(practice(lesson), 'exercise')}</span>)}
        </div>
      </div> : main ? <>
        <header class="title">
          <Avatar login={owner} size={2} />
          <h1 id="entry-title" tabIndex={-1}>{meta.title}</h1>
          <span class="pill">{copy ? 'My copy' : 'Public'}</span>
          {info.data?.forkOf && <small>forked from {info.data.forkOf}</small>}
          {live && info.data && <div class="actions">
            <Act run={() => act(me!, async () => {
              const { repo: fork } = await api<{ repo: string }>('repos/' + repo + '/fork', 'POST');
              location.hash = courseLink(fork, id);
            })}><Icon name="fork" />Fork <b>{info.data.forks}</b></Act>
            <Star me={me!} info={info.data} set={info.set} />
          </div>}
        </header>
        <div class="columns">
          <div>
            <div class="bar">
              <p class="facts"><Icon name="file" /><b>{lessons.length}</b> lessons <Icon name="pencil" /><b>{exercises}</b> exercises</p>
              <div class="actions">
                {!copy && !portable && <button type="button" class="button" id="clone" onClick={() => setCloning(true)}><Icon name="code" />Clone</button>}
                <a class="button primary" id="study" href={study}>Study</a>
              </div>
            </div>
            <div class="box files">
              {commits[0] && <Latest commit={commits[0]} />}
              {meta.units.map(unit => <section key={unit}>
                <h3><Icon name="folder" />{course.units[unit].title}</h3>
                {course.units[unit].lessons.map(key => <a key={key} href={base(key)}>
                  <Icon name="file" /><span>{course.lessons[key].title}</span>
                  <small>{last(key)?.title || count(practice(key), 'exercise')}</small>
                  <time>{last(key) && ago(last(key)!.at)}</time>
                </a>)}
              </section>)}
            </div>
            {panel(<h2 id="lesson-title" tabIndex={-1}><Icon name="book" />{course.lessons[lesson].title}</h2>)}
          </div>
          <aside>
            <section><h2>About</h2>
              {meta.summary && <p>{meta.summary}</p>}
              {meta.stamp && <p><span class="topic">{meta.stamp}</span></p>}
              {info.data && <ul class="plain">
                {info.data.license?.startsWith('CC') && <li><Icon name="law" />{info.data.license}</li>}
                <li><Icon name="star" />{count(info.data.stars, 'star')}</li>
                <li><Icon name="fork" />{count(info.data.forks, 'fork')}</li>
                <li><Icon name="history" />Updated {ago(info.data.updatedAt)}</li>
              </ul>}
            </section>
            {!copy && <section><h2>Contributors <b>{people.length}</b></h2>
              <ul class="plain people">{people.map(login => <li key={login}><Avatar login={login} /><Name login={login} /></li>)}</ul></section>}
          </aside>
        </div>
      </> : tab === 'pulls' ? item ? <PullView key={item} repo={repo} id={id} title={meta.title} number={item} me={me!} done={() => { info.reload(); loaded.reload(); history.reload(); }} />
          : <Pulls repo={repo} id={id} open={info.data?.pulls} />
        : tab === 'topics' ? item === 'new' ? <NewTopic repo={repo} id={id} me={me!} /> : item
          ? <TopicView key={item} repo={repo} number={item} me={me!} /> : <Topics repo={repo} id={id} open={info.data?.topics} />
        : history.error ? <Empty>{history.error}</Empty> : !history.data ? <Waiting /> : <History repo={repo} course={course} id={id} commits={commits} />}
    </section>

    {editing && <Editor target={editing} me={live ? me : null} portable={portable} close={() => setEditing(undefined)}
      save={mine && (next => { LeporoCourses.saveCopy(next, mine); setMine(next); })}
      opened={number => { info.reload(); location.hash = courseLink(repo, id, 'pulls', number); }} />}
    {cloning && <CloneDialog repo={repo} course={course} close={() => setCloning(false)}
      library={repo === official ? 'app.html?clone=' + id : study} />}
  </>;
}

function Filter({ closed, set, icon, open }: { closed: boolean; set: (closed: boolean) => void; icon: IconName; open?: number }) {
  return <div class="head filter" role="group" aria-label="Show">
    <button type="button" aria-pressed={!closed} onClick={() => set(false)}><Icon name={icon} />{open} Open</button>
    <button type="button" aria-pressed={closed} onClick={() => set(true)}><Icon name="check" />Closed</button></div>;
}
const Comments = ({ n }: { n: number }) => n > 0 ? <small class="count" aria-label={count(n, 'comment')}><Icon name="comment" />{n}</small> : null;

function Pulls({ repo, id, open }: { repo: string; id: string; open?: number }) {
  const [closed, setClosed] = useState(false);
  const { data, error } = useLoad(() => api<{ pulls: Pull[] }>('repos/' + repo + '/pulls?state=' + (closed ? 'closed' : 'open')), [repo, closed]);
  return <><h1 class="hidden">Pull requests</h1><div class="box list">
    <Filter closed={closed} set={setClosed} icon="pull" open={open} />
    {error ? <Empty>{error}</Empty> : !data ? <Waiting /> : !data.pulls.length ? <Empty>{closed ? 'Nothing closed yet.' : 'No open changes. Edit any exercise to propose one.'}</Empty>
      : data.pulls.map(pull => <a class="item" key={pull.number} href={courseLink(repo, id, 'pulls', pull.number)}>
        <StateIcon value={pull.draft ? 'draft' : pull.state} />
        <span><strong>{pull.title}</strong><small>#{pull.number} {pull.state === 'open' ? 'opened ' + ago(pull.createdAt) + ' by ' + pull.author.login
          : 'by ' + pull.author.login + ' was ' + pull.state + ' ' + ago(pull.updatedAt)}</small></span>
        <Comments n={pull.comments} />
      </a>)}
  </div></>;
}

function Topics({ repo, id, open }: { repo: string; id: string; open?: number }) {
  const [closed, setClosed] = useState(false);
  const { data, error } = useLoad(() => api<{ topics: Topic[] }>('repos/' + repo + '/topics?state=' + (closed ? 'closed' : 'open')), [repo, closed]);
  return <><div class="bar"><h1>Discussions</h1><a class="button primary" href={courseLink(repo, id, 'topics', 'new')}>New discussion</a></div>
    <div class="box list">
      <Filter closed={closed} set={setClosed} icon="discussion" open={open} />
      {error ? <Empty>{error}</Empty> : !data ? <Waiting /> : !data.topics.length ? <Empty>{closed ? 'Nothing closed yet.' : 'Ask about a lesson or suggest what’s missing.'}</Empty>
        : data.topics.map(topic => <a class="item" key={topic.number} href={courseLink(repo, id, 'topics', topic.number)}>
          <span class={'mood ' + (topic.open ? 'open' : 'merged')}><Icon name="discussion" /></span>
          <span><strong>{topic.title}</strong>{topic.labels.map(label => <span class="topic" key={label}>{label}</span>)}
            <small>#{topic.number} opened {ago(topic.createdAt)} by {topic.author.login}</small></span>
          <Comments n={topic.comments} />
        </a>)}
    </div></>;
}

function History({ repo, id, course, commits }: { repo: string; id: string; course: Copy; commits: Commit[] }) {
  const day = (commit: Commit) => new Date(commit.at).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });
  return <div class="history"><h1>History</h1>{[...new Set(commits.map(day))].map(date => <section key={date}>
    <h2><Icon name="commit" />{date}</h2>
    <ol class="box">{commits.filter(commit => day(commit) === date).map(commit => <li key={commit.sha}>
      <div><strong>{commit.title}</strong>
        <small><Avatar login={commit.author.login} /><Name login={commit.author.login} /> {ago(commit.at)}
          {commit.lessons.filter(key => course.lessons[key]).map(key => <a class="topic" key={key} href={courseLink(repo, id, key)}>{course.lessons[key].title}</a>)}</small></div>
      <a class="sha" href={'https://github.com/' + repo + '/commit/' + commit.sha}>{commit.sha.slice(0, 7)}</a>
    </li>)}</ol>
  </section>)}</div>;
}
