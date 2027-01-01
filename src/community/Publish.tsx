import { Icon } from '../Icon';
import { useState } from 'preact/hooks';
import { copies, lessonIds } from '../app/model';
import { act, api, count, type Copy, type Me } from './api';
import { CopyButton } from './Editor';
import { courseLink } from './route';
import { Create } from './Experience';
import { Act, Top, useTitle } from './ui';

export function New({ me, experience }: { me: Me | null; experience?: boolean }) {
  useTitle(experience ? 'New experience' : 'New course');
  return <><Top me={me}><nav class="tabs" aria-label="New">
    <a href="#new" aria-current={experience ? undefined : 'page'}><Icon name="book" />Course</a>
    <a href="#new/experience" aria-current={experience ? 'page' : undefined}><Icon name="play" />Experience</a></nav></Top>
    {experience ? <Create me={me} /> : <Publish me={me} />}</>;
}

function Publish({ me }: { me: Me | null }) {
  const [saved] = useState(() => copies().saved);
  const [course, setCourse] = useState<Copy | undefined>(saved[0]);
  const [name, setName] = useState(saved[0]?.course || '');
  const [topic, setTopic] = useState(''), [problem, setProblem] = useState('');
  const choose = (next: Copy) => { setCourse(next); setName(next.course); setProblem(''); };
  const meta = course?.courses[course.course];
  const brief = 'Write a Leporo course' + (topic.trim() ? ' that teaches ' + JSON.stringify(topic.trim()) : '. Ask me what it should teach first') +
    '. Use the leporo CLI and read https://github.com/migarci2/leporo/blob/main/CONTRIBUTING.md for the format. Each lesson needs three worked examples, six practice questions and an unseen check. ' +
    'Write original material and verify every answer. Run leporo check, then export the course as a .leporo.json file. Do not publish it.';
  return <section class="wrap form">
    <h1>Create a new course</h1>
      <section class="box"><h2 class="head">Write it</h2><div class="body">
        <label for="topic">What should someone learn?</label>
        <input id="topic" type="text" maxLength={160} placeholder="Count a bar of music" value={topic} onInput={e => setTopic(e.currentTarget.value)} />
        <CopyButton text={brief}>Copy for your agent</CopyButton>
      </div></section>
      <section class="box"><h2 class="head">Share it</h2><div class="body">
        {saved.length > 0 && <><label for="mine">From my courses</label>
          <select id="mine" onChange={e => { const found = saved.find(s => s.course === e.currentTarget.value); if (found) choose(found); }}>
            {saved.map(s => <option value={s.course} key={s.course}>{s.courses[s.course].title}</option>)}</select></>}
        <label for="file">{saved.length ? 'Or a file' : 'Course file'}</label>
        <input id="file" type="file" accept=".json,application/json" onChange={async e => {
          const file = e.currentTarget.files?.[0];
          if (!file) return;
          try { choose(LeporoCourses.parse(await file.text())); } catch { setProblem('This file isn’t a complete Leporo course.'); }
        }} />
        {problem && <p class="problem" role="alert">{problem}</p>}
        {course && meta && <div class="ready">
          <h3>{meta.title}<small>{count(lessonIds(course).length, 'lesson')} · public · CC BY 4.0</small></h3>
          <label for="repo-name">Repository name</label>
          <div class="repo-name"><span>{me?.person ? me.person.login : 'you'}</span><i>/</i>
            <input id="repo-name" type="text" maxLength={80} value={name} pattern="[a-z0-9]+(-[a-z0-9]+)*" onInput={e => setName(e.currentTarget.value)} /></div>
          {me ? <div class="actions"><Act class="button primary" disabled={!LeporoCourses.slug(name)} run={() => act(me, async () => {
            const made = await api<{ repo: string; id: string }>('courses', 'POST', { name, course });
            location.hash = courseLink(made.repo, made.id);
          })}>{me.person ? 'Publish course' : 'Sign in with GitHub to publish'}</Act></div>
            : <p class="note">Publishing needs Leporo Cloud. From your computer, run <code>leporo publish</code>.</p>}
        </div>}
      </div></section>
  </section>;
}
