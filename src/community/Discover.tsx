import { Icon, Stamp } from '../Icon';
import { useMemo, useState } from 'preact/hooks';
import { lessonIds } from '../app/model';
import { ago, api, count, official, type Activity, type Card, type Me, type Tool } from './api';
import { Hare, Crowd, hop } from './Hare';
import { courseLink, personLink } from './route';
import { Empty, Exercise, Name, StateIcon, Top, useLoad, useTitle, Waiting } from './ui';

const subjects: Record<string, string> = { mathematics: 'Mathematics', languages: 'Languages', code: 'Code' };

export function builtin(): Card[] {
  return Object.entries(LEPORO_LIBRARY.courses).map(([id, course]) => ({
    repo: official, id, sha: '', title: course.title, summary: course.summary, stamp: course.stamp, units: course.units.length,
    lessons: lessonIds(LeporoCourses.pack(LEPORO_LIBRARY, id)).length, stars: 0, forks: 0, pulls: 0,
    owner: { login: official.split('/')[0] }, updatedAt: ''
  }));
}

/** A course, or an experience when it has no lessons of its own. */
export function CourseCard({ card }: { card: Tool & Partial<Card> }) {
  return <a class="box card" href={courseLink(card.repo, card.id || '')}>
    <Stamp name={card.stamp} />
    <div>
      <h3>{card.title}</h3>
      {card.summary && <p>{card.summary}</p>}
      <small>
        <span><Hare login={card.owner.login} />{card.owner.login}</span>
        {card.lessons && <span>{count(card.lessons, 'lesson')}</span>}
        {card.stars > 0 && <span aria-label={count(card.stars, 'star')}><Icon name="star" />{card.stars}</span>}
        {card.pulls > 0 && <span aria-label={count(card.pulls, 'open pull request')}><Icon name="pull" />{card.pulls}</span>}
      </small>
    </div>
  </a>;
}

const about: Record<string, string> = { 'Standard lesson': 'Examples, questions and a check.', Code: 'Write a function and run its tests.',
  Video: 'Watch it or read the transcript.', '3D simulation': 'Launch a ball at a target.', 'Mixed lesson': 'Several of these in one sequence.' };
/** What the reader brings with it. Each card opens a lesson that uses it. */
const included = Object.values({ ...Object.fromEntries(Object.entries(LEPORO_LIBRARY.lessons).reverse().flatMap(([id, lesson]) =>
  // A mixed lesson brings its blocks too.
  [undefined, ...(lesson.experience === 'mixed' ? [...lesson.steps, lesson.held] : [])].map(step => {
    const plugin = LeporoCourses.experience(lesson, step);
    return [plugin.id, { id, name: plugin.name, stamp: lesson.stamp }];
  }))) }).sort((a, b) => Object.keys(about).indexOf(a.name) - Object.keys(about).indexOf(b.name));

const verbs = {
  'pull-opened': 'opened a pull request', 'pull-merged': 'merged a pull request', discussion: 'started a discussion',
  fork: 'forked', star: 'starred', commit: 'updated'
};
export function Feed({ items, cards }: { items: Activity[]; cards: Card[] }) {
  // Stars arrive in bursts. One line for each course leaves room for what people wrote.
  const stars = new Map<string, number>();
  for (const { kind, repo } of items) if (kind === 'star') stars.set(repo, (stars.get(repo) || 0) + 1);
  const shown = items.filter((item, i) => item.kind !== 'star' || items.findIndex(x => x.kind === 'star' && x.repo === item.repo) === i).slice(0, 8);
  return <ol class="feed">{shown.map((item, i) => {
    const others = item.kind === 'star' ? stars.get(item.repo)! - 1 : 0;
    const card = cards.find(c => c.repo === item.repo);
    const tab = item.kind === 'discussion' ? 'topics' : item.kind === 'commit' ? 'history' : 'pulls';
    const href = card && (item.number ? courseLink(card.repo, card.id, tab, item.number) : courseLink(card.repo, card.id));
    return <li key={i}><Hare login={item.actor.login} size={2} />
      <div><p class="byline"><Name login={item.actor.login} /> {others > 0 && 'and ' + count(others, 'other')} {verbs[item.kind]} <time dateTime={item.at}>{ago(item.at)}</time></p>
        <a href={href}>{item.title || card?.title || item.repo}</a></div></li>;
  })}</ol>;
}

function TryOne() {
  const all = useMemo(() => Object.keys(LEPORO_LIBRARY.courses).flatMap(id => {
    const course = LeporoCourses.pack(LEPORO_LIBRARY, id);
    return lessonIds(course).flatMap(lesson => course.lessons[lesson].steps.filter(s => s.type === 'question')
      .map(step => ({ step, lesson, id, title: course.courses[id].title })));
  }), []);
  const [at, next] = useState(() => Math.floor(Date.now() / 864e5) * 7 % all.length);
  const { step, id, lesson, title } = all[at];
  return <section class="box try" aria-labelledby="try-title">
    <div class="head"><h2 id="try-title">Try one</h2>
      <button type="button" class="quiet" onClick={() => next((at + 11) % all.length)}>Another</button></div>
    <div class="body"><Exercise step={step} key={at} />
      <a class="from" href={courseLink(official, id, lesson)}>{title} <Icon name="right" /></a></div>
  </section>;
}

export function Discover({ me, experiences }: { me: Me | null; experiences?: boolean }) {
  const [text, setText] = useState(''), [subject, setSubject] = useState(''), [recent, setRecent] = useState(false);
  const [following, follow] = useState(false);
  const courses = useLoad<{ courses: (Tool & Partial<Card>)[] }>(() => {
    const sort = '?sort=' + (recent ? 'recent' : 'popular');
    if (!me) return Promise.resolve({ courses: experiences ? [] : builtin() });
    return experiences ? api<{ experiences: Tool[] }>('experiences' + sort).then(answer => ({ courses: answer.experiences })) : api<{ courses: Card[] }>('courses' + sort);
  }, [!!me, recent]);
  const activity = useLoad(() => me && !experiences ? api<{ activity: Activity[] }>('activity' + (following ? '?following=1' : '')) : Promise.resolve(undefined), [!!me, following]);
  const all = courses.data?.courses || (courses.error && !experiences ? builtin() : []);
  useTitle(experiences ? 'Experiences' : '');
  const query = text.trim().toLowerCase();
  const shown = all.filter(card => (!subject || card.stamp === subject)
    && (!query || [card.title, card.summary, card.owner.login].join(' ').toLowerCase().includes(query)));
  const present = Object.keys(subjects).filter(key => all.some(card => card.stamp === key));
  return <>
    <Top me={me}><nav class="tabs" aria-label="Discover">
      <a href="#" aria-current={experiences ? undefined : 'page'}><Icon name="book" />Courses</a>
      <a href="#experiences" aria-current={experiences ? 'page' : undefined}><Icon name="play" />Experiences</a></nav></Top>
    <header id="intro">
      <Crowd />
      <h1>{experiences ? 'Experiences' : 'Discover'}</h1>
      <label class="search"><Icon name="search" /><input type="search" id="search" aria-label={experiences ? 'Search experiences' : 'Search courses'} placeholder={experiences ? 'Simulators, instruments, puzzles' : 'What do you want to learn?'} value={text}
        onFocus={hop} onInput={e => setText(e.currentTarget.value)} /></label>
      <div class="filter" role="group" aria-label="Subject">
        {['', ...present].map(key => <button type="button" key={key} aria-pressed={subject === key}
          onClick={() => { setSubject(key); hop(); }}>{key ? subjects[key] : 'All'}</button>)}
      </div>
    </header>
    <div class="wrap columns">
      <div>
        {me && <div class="bar"><div class="filter" role="group" aria-label="Order">
          <button type="button" aria-pressed={!recent} onClick={() => setRecent(false)}>Popular</button>
          <button type="button" aria-pressed={recent} onClick={() => setRecent(true)}>Recent</button></div>
          {experiences ? <a class="button primary" href="#new/experience"><Icon name="plus" />New experience</a>
            : <a class="button primary" href="#new"><Icon name="plus" />New course</a>}</div>}
        {!courses.data && !courses.error ? <Waiting rows={4} /> : shown.length
          ? <div class="cards">{shown.map(card => <CourseCard card={card} key={card.repo + card.id} />)}</div>
          : experiences ? <Empty>{!me ? 'Shared experiences open on Leporo Cloud.' : courses.error || <>Nothing like that yet. <a href="#new/experience">Make the first one</a></>}</Empty>
          : <Empty>No course on that yet. {me ? <a href="#new">Share the first one</a> : 'Try another word.'}</Empty>}
        {me && !experiences && <section class="activity" aria-labelledby="activity-title">
          <div class="bar"><h2 id="activity-title">Activity</h2>
            {me.person && <div class="filter" role="group" aria-label="Activity from">
              <button type="button" aria-pressed={!following} onClick={() => follow(false)}>Everyone</button>
              <button type="button" aria-pressed={following} onClick={() => follow(true)}>Starred</button></div>}</div>
          {activity.error ? <Empty>{activity.error}</Empty> : !activity.data ? <Waiting />
            : activity.data.activity.length ? <Feed items={activity.data.activity} cards={all as Card[]} />
            : <Empty>{following ? 'Star a course to follow it here.' : 'Quiet for now.'}</Empty>}
        </section>}
      </div>
      <aside>{!experiences ? <TryOne /> : <section><h2>In every course</h2><ul class="plain included">{included.map(item =>
        <li key={item.name}><a href={'#lessons/' + item.id}>{item.name}</a><small>{about[item.name]}</small></li>)}</ul></section>}</aside>
    </div>
  </>;
}

export function PersonView({ login, me }: { login: string; me: Me | null }) {
  const { data, error } = useLoad(() => me ? api<{ name?: string; bio?: string; courses: Card[]; experiences: Tool[]; merged: Activity[] }>('people/' + login)
    : Promise.resolve({ name: undefined, bio: undefined, courses: builtin().filter(card => card.owner.login === login), experiences: [], merged: [] }), [login, !!me]);
  useTitle(login);
  return <><Top me={me} path={<><i>/</i><a href={personLink(login)}><strong>{login}</strong></a></>} />
    <section class="wrap person">
      <header><Hare login={login} size={10} />
        <h1>{data?.name || login}{data?.name && <span>{login}</span>}</h1>
        {data?.bio && <p>{data.bio}</p>}
        <a class="button" href={'https://github.com/' + login}>GitHub</a></header>
      <div>{error ? <Empty>{error}</Empty> : !data ? <Waiting /> : <>
        {data.courses.length > 0 && <><h2>Courses</h2><div class="cards">{data.courses.map(card => <CourseCard card={card} key={card.repo + card.id} />)}</div></>}
        {data.experiences.length > 0 && <><h2>Experiences</h2><div class="cards">{data.experiences.map(card => <CourseCard card={card} key={card.repo} />)}</div></>}
        {data.merged.length > 0 && <><h2>Contributions</h2><div class="box list">{data.merged.map(({ repo, number, title, at }) => {
          const card = ([...data.courses, ...data.experiences, ...builtin()] as (Tool & Partial<Card>)[]).find(card => card.repo === repo);
          return <a class="item" key={repo + number} href={card ? courseLink(repo, card.id || '', 'pulls', number!) : 'https://github.com/' + repo + '/pull/' + number}>
            <StateIcon value="merged" /><span><strong>{title}</strong><small>{repo}#{number} merged {ago(at)}</small></span></a>;
        })}</div></>}
        {!data.courses.length && !data.experiences.length && !data.merged.length && <Empty>Nothing shared yet.</Empty>}
      </>}</div>
    </section></>;
}
