import { useEffect, useRef, useState } from 'preact/hooks';
import { review, repository } from './github';
import { languageNames, type Copy, type Lesson, type Media, type Step } from './model';

function Video({ media }: { media: Media }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const player = LeporoCourses.videoPlayer(media);
    host.current!.replaceChildren(player);
    return () => player.remove();
  }, [media]);
  return <div ref={host} />;
}

function Exercise({ step, lesson }: { step: Step; lesson: Lesson }) {
  const [picked, choose] = useState<number>();
  return <div class="exercise">
    {step.title && <strong>{step.title}</strong>}
    {step.experience && <p><small>
      {LeporoCourses.experience(lesson, step).name}{step.experience === 'standard' && ' · ' + step.type}
      {step.from && <> · Input from <code>{step.from}</code></>}
      {step.id && <> · Output <code>{step.id}</code></>}
    </small></p>}
    {step.body.map(line => <p>{line}</p>)}
    {step.type === 'trajectory' && <p>Launch speed {step.speed} m/s · {step.from ? 'Default' : 'Starting'} angle {step.angle}° · Target {step.target} m ± {step.tolerance} m</p>}
    {step.method && <ol>{step.method.map(line => <li>{line}</li>)}</ol>}
    {step.table && <div class="table"><table><tbody>{step.table.map((row, i) =>
      <tr>{row.map(cell => i === 0 ? <th scope="col">{cell}</th> : <td>{cell}</td>)}</tr>
    )}</tbody></table></div>}
    {step.media?.map(media => media.type === 'video' && media.src.startsWith('data:') ? <Video media={media} /> : <p>
      <strong>{media.type === 'image' ? 'Image' : 'Video'}</strong> · {media.type === 'image' ? media.alt : media.transcript}
      {media.caption && <> · {media.caption}</>}
      <br />{media.type === 'image' && media.src.startsWith('data:')
        ? <img src={media.src} alt={media.alt} loading="lazy" style={{ imageRendering: 'auto' }} />
        : <small>{media.src}</small>}
    </p>)}
    {step.cases && <div class="table"><table>
      <thead><tr><th scope="col">Input</th><th scope="col">Expected result</th></tr></thead>
      <tbody>{step.cases.map(item => <tr>
        <td><code>{JSON.stringify(item.input)}</code></td><td><code>{JSON.stringify(item.expected)}</code></td>
      </tr>)}</tbody>
    </table></div>}
    {step.hint && <p>Hint · {step.hint}</p>}
    {step.options?.map((choice, i) =>
      <button key={i} aria-pressed={i === picked} onClick={() => choose(i)}>{choice}</button>)}
    {picked !== undefined && <p role="status">{picked === step.answer ? 'Correct' : 'Try again'}</p>}
    {step.solution && <details>
      <summary>Show solution</summary>
      {step.options && step.answer !== undefined && <strong>{step.options[step.answer]}</strong>}
      {step.solution.map(line => <p>{line}</p>)}
    </details>}
  </div>;
}

function outline(data?: Copy) {
  if (!data) return [];
  const course = data.courses[data.course];
  const lines = [course.title, course.summary, course.stamp];
  for (const id of course.units) {
    const unit = data.units[id];
    lines.push(unit.title, unit.summary, unit.stamp);
    for (const key of unit.lessons) {
      const lesson = data.lessons[key];
      lines.push(lesson.title, lesson.summary, lesson.stamp, LeporoCourses.experience(lesson).name, languageNames(lesson));
    }
  }
  return lines.filter(Boolean);
}

function sameStep(a?: Step, b?: Step) {
  if (!a || !b) return a === b;
  return (Object.keys({...a, ...b}) as (keyof Step)[]).every(k => JSON.stringify(a[k]) === JSON.stringify(b[k]));
}

function Changes({ before, after }: { before?: Copy; after?: Copy }) {
  const all = new Set([...Object.keys(before?.lessons || {}), ...Object.keys(after?.lessons || {})]);
  const changes = [];
  if (JSON.stringify(outline(before)) !== JSON.stringify(outline(after))) {
    changes.push(<details class="change"><summary>Course outline</summary>
      <h3>Before</h3><p>{outline(before).join(' · ') || 'New course'}</p>
      <h3>Proposed</h3><p>{outline(after).join(' · ') || 'Course removed'}</p>
    </details>);
  }
  for (const id of all) {
    const left = before?.lessons[id], right = after?.lessons[id], lesson = right || left!;
    function compare(a: Step | undefined, b: Step | undefined, name: string, kind: 'step' | 'review' | 'check', index = 0) {
      if (sameStep(a, b)) return;
      const added = !left ? 'New lesson' : kind === 'review' ? 'New review' : 'New step';
      const removed = !right ? 'Lesson removed' : kind === 'review' ? 'Review removed' : 'Step removed';
      changes.push(<details key={id + '/' + kind + index} class="change" open={!changes.length} onToggle={event => {
        const change = event.currentTarget;
        if (!change.open) change.querySelectorAll('video').forEach(video => video.pause());
      }}>
        <summary>{lesson.title} · {name}</summary>
        <h3>Before</h3>{a && left ? <Exercise step={a} lesson={left} /> : <p>{added}</p>}
        <h3>Proposed</h3>{b && right ? <Exercise step={b} lesson={right} /> : <p>{removed}</p>}
      </details>);
    }
    let exercise = 0;
    for (let i = 0; i < Math.max(left?.steps.length ?? 0, right?.steps.length ?? 0); i++) {
      const a = left?.steps[i], b = right?.steps[i], step = b || a!;
      if (LeporoCourses.experience(b ? right! : left!, step).graded(step)) exercise++;
      compare(a, b, step.title || 'Exercise ' + exercise, 'step', i);
    }
    compare(left?.held, right?.held, 'Independent check', 'check');
    for (let i = 0; i < Math.max(left?.reviews?.length ?? 0, right?.reviews?.length ?? 0); i++) {
      compare(left?.reviews?.[i], right?.reviews?.[i], 'Review ' + (i + 1), 'review', i);
    }
  }
  return changes.length ? <section class="changes">{changes}</section> : <p>No lesson changes in this course.</p>;
}

export function Proposals({params}: {params: URLSearchParams}) {
  const repo = params.get('changes') || '', id = params.get('course') || '', number = params.get('pull');
  const [result, setResult] = useState<Awaited<ReturnType<typeof review>>>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    review(repo, id, number, controller.signal).then(setResult).catch(() => setFailed(true))
      .finally(() => clearTimeout(timeout));
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [repo, id, number]);

  if (!repository.test(repo) || !LeporoCourses.slug(id) || (number && !/^[1-9][0-9]{0,9}$/.test(number))) {
    return <p role="alert">This review link is invalid.</p>;
  }
  const index = 'app.html?changes=' + repo + '&course=' + id;
  const course = repo === 'migarci2/leporo' ? 'community.html#courses/' + id : 'app.html?repo=' + repo + '&course=' + id;
  return <>
    <a class="back" href={number ? index : course}>← {number ? 'Pull requests' : 'Course'}</a>
    <h1 class="course-title">{result?.proposal?.title || 'Pull requests'}</h1>
    <p class="revision">{repo} · {id}{result?.sha && ' · ' + result.sha.slice(0, 7)}</p>
    {failed ? <p role="alert" class="problem">Couldn’t load the public revisions. Check this proposal on GitHub.</p>
      : !result ? <p role="status">Reading public proposals…</p>
      : result.list ? result.list.length ?
        <><p>Recent open requests in this repository. Choose one to see what changes in this course.</p>
          {result.list.map(pr => <a class="row remote" key={pr.number} href={index + '&pull=' + pr.number}>
            <span><strong>{pr.title}</strong><small>#{pr.number} · {pr.user.login}</small></span><span aria-hidden="true">→</span>
          </a>)}</> : <p>No open pull requests in this repository.</p>
        : <Changes before={result.before} after={result.after} />}
    <a class="text-link" href={'https://github.com/' + repo + (number ? '/pull/' + number : '/pulls')}>
      {number ? 'Review on GitHub' : 'All pull requests on GitHub'} ↗
    </a>
  </>;
}
