import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { connect, type Copy, type Me } from './api';
import { CourseView } from './Course';
import { Discover, PersonView } from './Discover';
import { ExperienceView } from './Experience';
import { New } from './Publish';
import { read } from './route';
import { Top } from './ui';

const root = document.querySelector<HTMLElement>('main.community')!;
const portable = root.hasAttribute('data-portable');
const mine = new URLSearchParams(location.search).get('copy');
let copy: Copy | undefined, missing = false;
if (mine !== null) try { copy = LeporoCourses.readCopy(mine); } catch { missing = true; }

function App() {
  const [hash, setHash] = useState(location.hash);
  const [me, setMe] = useState<Me | null>();
  useEffect(() => {
    const move = () => {
      // Moving between the lessons of one course keeps the place on the page.
      const key = (value: string) => { const r = read(value); return r.page === 'course' ? [r.repo, r.id, r.tab, r.item, !!r.lesson].join() : JSON.stringify(r); };
      setHash(old => { if (key(old) !== key(location.hash)) scrollTo(0, 0); return location.hash; });
    };
    addEventListener('hashchange', move);
    connect().then(setMe);
    return () => removeEventListener('hashchange', move);
  }, []);
  const route = copy ? { page: 'course' as const, repo: 'migarci2/leporo', id: copy.course, tab: 'course' as const,
    lesson: hash.replace(/^#/, '').split('/').slice(hash.startsWith('#courses/') ? 2 : 1)[0] } : read(hash);
  if (missing) return <><Top me={me} /><section class="wrap narrow"><h1>Copy unavailable</h1><p class="empty">Open your courses in the browser where you cloned this course.</p>
    <a class="button primary" href="app.html?courses">My courses</a></section></>;
  if (me === undefined && !copy) return <Top />;
  const who = me || null;
  return route.page === 'course' ? <CourseView key={route.repo + '/' + route.id} route={route} me={who} copy={copy} portable={portable} />
    : route.page === 'person' ? <PersonView key={route.login} login={route.login} me={who} />
    : route.page === 'experience' ? <ExperienceView key={route.repo} route={route} me={who} />
    : route.page === 'new' ? <New me={who} experience={route.experience} /> : <Discover key={String(route.experiences)} me={who} experiences={route.experiences} />;
}

render(<App />, root);
