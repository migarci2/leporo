import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../Icon';
import { official, page, type Copy, type Step } from './api';
import { courseLink } from './route';
import { Exercise } from './ui';

/** Where the code of a step comes from, when somebody shared its experience. */
export function sourceOf(course: Copy, lesson: string, step: Step) {
  const repo = step.experience || course.lessons[lesson]?.experience || '', sha = course.courses[course.course].dependencies?.[repo];
  return LeporoCourses.pages[repo] ?? (sha ? () => page(repo, sha) : undefined);
}

/* One lesson as the learner meets it: the explanation and the practice, where GitHub would show the file. */
export function LessonPanel({ course, id, head, href, also, edit, own, link }: {
  course: Copy; id: string; head: ComponentChildren; href: string; also: { id: string; title: string }[];
  edit: (step: number | 'held') => void; own: boolean; link: (lesson: string) => string;
}) {
  const lesson = course.lessons[id], plugin = LeporoCourses.experience(lesson), mixed = plugin.id === 'mixed';
  const steps = lesson.steps.map((step, i) => ({ step, i: i as number | 'held' }));
  const graded = (step: Step) => LeporoCourses.experience(lesson, step).graded(step);
  // The steps of a mixed lesson build on each other, so all of them show in order.
  const practice = steps.filter(({ step }) => mixed || graded(step)), intro = steps.slice(0, steps.indexOf(practice[0]));
  const number = (n: number) => practice.slice(0, n + 1).filter(item => graded(item.step)).length;
  // The author of a copy can grow a lesson. A standard one always has the same twelve steps.
  const grows = own && plugin.id !== 'standard';
  if (grows) practice.push({ step: lesson.held, i: 'held' });
  const [at, go] = useState(0);
  useEffect(() => go(0), [id]);
  const { step, i } = practice[Math.min(at, practice.length - 1)], check = i === 'held';
  return <article class="box lesson" aria-labelledby="lesson-title">
    <header class="head">{head}<a class="button" href={href}>Open lesson</a></header>
    <div class="body">
      {intro.length > 0 && <details class="example"><summary>{intro.at(-1)!.step.title}</summary>
        {intro.map(item => <Exercise step={item.step} key={id + item.i} edit={() => edit(item.i)} />)}</details>}
      <div class="steps" role="group" aria-label="Exercises">{practice.map((item, n) =>
        <button type="button" key={item.i} aria-pressed={n === at} class={item.i === 'held' ? 'check' : ''}
          aria-label={item.i === 'held' ? 'Independent check' : graded(item.step) ? 'Exercise ' + number(n) : item.step.title} onClick={() => go(n)}>
          {item.i === 'held' ? 'Check' : graded(item.step) ? number(n) : <Icon name={item.step.type === 'video' ? 'play' : 'book'} />}</button>)}
        {grows && lesson.steps.length < 24 && <button type="button" aria-label="Add an exercise" onClick={() => edit(lesson.steps.length)}><Icon name="plus" /></button>}</div>
      <Exercise step={step} lesson={lesson} key={id + i} source={sourceOf(course, id, step)} check={check} edit={() => edit(i)} />
      {lesson.requires && <p class="also">After {lesson.requires.map((key, n) => <span key={key}>{n > 0 && ', '}<a href={link(key)}>{course.lessons[key].title}</a></span>)}</p>}
      {also.length > 0 && <p class="also">Also in {also.map((course, n) => <span key={course.id}>{n > 0 && ', '}<a href={courseLink(official, course.id, id)}>{course.title}</a></span>)}</p>}
    </div>
  </article>;
}
