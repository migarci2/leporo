import { Icon } from '../Icon';
import { useEffect, useState } from 'preact/hooks';
import { lessonFormat, lessonIds, type Copy } from './model';
import { openRepo } from './github';

const explain = (error: unknown) => error instanceof Error && error.constructor === Error
  ? error.message : 'Could not open this course. Check the file format or try a local .leporo.json file.';

export function ImportCourse({ params }: { params: URLSearchParams }) {
  const repo = params.get('repo');
  const [course, setCourse] = useState<Copy>();
  const [source, setSource] = useState<Awaited<ReturnType<typeof openRepo>>>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!!repo);
  useEffect(() => {
    if (!repo) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    (async () => {
      const remote = await openRepo(repo, params.get('ref'), controller.signal);
      setSource(remote);
      const id = params.get('course') ?? (remote.courses.length === 1 ? remote.courses[0].id : null);
      if (id) setCourse(await remote.load(id));
    })().catch(err => setError(controller.signal.aborted ? 'GitHub took too long to respond.' : explain(err)))
      .finally(() => { clearTimeout(timeout); setLoading(false); });
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [repo]);

  async function read(file?: File) {
    if (!file) return;
    setError('');
    setCourse(undefined);
    try {
      if (file.size > 2_000_000) throw new Error('The course exceeds the 2 MB import limit.');
      setCourse(LeporoCourses.parse(await file.text()));
    } catch (err) { setError(explain(err)); }
  }
  function save() {
    if (!course) return;
    try {
      LeporoCourses.saveCopy(course);
      location.assign('app.html?copy=' + course.course);
    } catch (err) {
      setError(err instanceof DOMException ? 'The browser could not save this course. Check your storage settings.' : explain(err));
    }
  }

  return <>
    <a class="back" href="app.html?courses"><Icon name="left" /> Courses</a>
    <h1>{repo ? 'Open from GitHub' : 'Import a course'}</h1>
    {!repo && <div class="import-form">
      <form method="get" action="app.html">
        <label for="repository">Public GitHub repository</label>
        <div class="repo-input">
          <input required id="repository" name="repo" placeholder="migarci2/leporo" autoComplete="off" autoCapitalize="none" spellcheck={false} />
          <button type="submit" class="button primary">Open</button>
        </div>
        <p>Use the owner and repository name. Leporo reads the course files from GitHub.</p>
      </form>
      <label for="upload">Course file on this device</label>
      <input id="upload" type="file" accept=".json,application/json" onChange={event => read(event.currentTarget.files?.[0])} />
      <p>Choose a .leporo.json file up to 2 MB. It stays in your browser.</p>
    </div>}
    {source && <p class="revision"><a href={'https://github.com/' + source.repo + '/tree/' + source.sha}>{source.repo} · {source.sha.slice(0, 7)} <Icon name="out" /></a></p>}
    {loading && <p role="status">Reading course files…</p>}
    {error && <p class="problem" role="alert">{error}</p>}
    {!loading && !course && source && source.courses.map(({id, title}) =>
      <a class="row remote" key={id} href={'app.html?' + new URLSearchParams({repo: source.repo, course: id, ref: source.sha})}><strong>{title}</strong><Icon name="right" /></a>)}
    {course && <section class="confirm" aria-live="polite">
      <h2>{course.courses[course.course].title}</h2>
      <p>{course.courses[course.course].summary}</p>
      <ol>{lessonIds(course).map(id => {
        const lesson = course.lessons[id];
        const format = lessonFormat(lesson);
        return <li key={id}>{lesson.title}{format && ' · ' + format}</li>;
      })}</ol>
      <button class="button primary" onClick={save}>Save to my library</button>
      {source && <a class="text-link" href={'app.html?changes=' + source.repo + '&course=' + course.course}>Pull requests <Icon name="right" /></a>}
    </section>}
    <a class="text-link" href="community.html">Browse Community <Icon name="right" /></a>
  </>;
}
