import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { official, type Copy } from './api';
import { courseLink } from './route';
import { Exercise } from './ui';

/* One lesson as the learner meets it: an example and the practice, where GitHub would show the file. */
export function LessonPanel({ course, id, head, href, also, edit }: {
  course: Copy; id: string; head: ComponentChildren; href: string; also: { id: string; title: string }[]; edit: (step: number) => void;
}) {
  const lesson = course.lessons[id];
  const practice = lesson.steps.map((step, i) => ({ step, i })).filter(({ step }) => step.type === 'question');
  const [at, go] = useState(0);
  useEffect(() => go(0), [id]);
  const { step, i } = practice[at], example = lesson.steps.find(s => s.type === 'example')!;
  return <article class="box lesson" aria-labelledby="lesson-title">
    <header class="head">{head}<a class="button" href={href}>Open lesson</a></header>
    <div class="body">
      <details class="example"><summary>{example.title}</summary><Exercise step={{ ...example, title: undefined }} key={id} /></details>
      <div class="steps" role="group" aria-label="Exercises">{practice.map((item, n) =>
        <button type="button" key={item.i} aria-pressed={n === at} aria-label={'Exercise ' + (n + 1)} onClick={() => go(n)}>{n + 1}</button>)}</div>
      <Exercise step={step} key={id + i} edit={() => edit(i)} />
      {also.length > 0 && <p class="also">Also in {also.map((course, n) => <span key={course.id}>{n > 0 && ', '}<a href={courseLink(official, course.id, id)}>{course.title}</a></span>)}</p>}
    </div>
  </article>;
}
