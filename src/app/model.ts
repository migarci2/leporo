interface Entry { title: string; summary?: string; stamp?: string }
type Language = keyof typeof import('../experiences/languages.json');
export type Media = { src: string; caption?: string } & (
  { type: 'image'; alt: string } | { type: 'video'; transcript: string }
);
export interface Step {
  type: 'text' | 'example' | 'question' | 'code' | 'video' | 'trajectory' | 'activity';
  /** In a mixed lesson, the plugin of this block. */
  experience?: string;
  id?: string;
  from?: string;
  speed?: number;
  angle?: number;
  target?: number;
  tolerance?: number;
  title?: string;
  body: string[];
  media?: Media[];
  cases?: { input: unknown; expected: unknown }[];
  hint?: string;
  data?: Record<string, unknown>;
  table?: string[][];
  method?: string[];
  options?: string[];
  answer?: number;
  solution?: string[];
}
export interface Lesson extends Entry {
  requires?: string[];
  /** A built-in experience, `mixed`, or the repository of a shared one such as ada/orbit. */
  experience?: string;
  languages?: Language[];
  steps: Step[];
  held: Step;
  reviews?: Step[];
}
interface Progress {
  at: number;
  check: boolean;
  review?: boolean;
  variant?: number;
  answers: Record<number, unknown>;
  reviewAt?: number;
  updatedAt?: number;
  attemptedAt?: number;
  streak?: number;
  drills?: number;
  drill?: { at: number };
}
export interface Library {
  /** `dependencies` pins each shared experience to one commit. */
  courses: Record<string, Entry & { units: string[]; dependencies?: Record<string, string> }>;
  units: Record<string, Entry & { lessons: string[] }>;
  lessons: Record<string, Lesson>;
}
/** experience.json, in the repository of a shared experience. */
export interface Shared extends Entry { format: 'leporo-experience/1'; steps: Step[]; held: Step }
export interface Copy extends Library { format: 'leporo-course/1'; course: string }

// Classic scripts also work when the compiled app opens directly from disk.
declare global {
  const LEPORO_LIBRARY: Library;
  const LeporoCourses: {
    slug(value: unknown): value is string;
    languages: Record<Language, { name: string }>;
    assessment(lesson: Lesson, variant?: number): Step;
    nextVariant(lesson: Lesson, saved: Progress): number;
    videoPlayer(media: Media): HTMLElement;
    experience(lesson: Lesson, step?: Step): {
      id: string;
      name: string;
      graded(step: Step): boolean;
      correct(step: Step, answer: unknown): boolean;
    };
    repository: RegExp;
    maxPage: number;
    needs(lessons: Lesson[]): string[];
    shared(item: unknown, repo: string): item is Shared;
    keep(repo: string, sha: string, html: string): Promise<unknown>;
    kept(repo: string, sha: string): Promise<string | undefined>;
    download(repo: string, sha: string): Promise<string>;
    pages: Record<string, string>;
    abilities(): Promise<{ source: 'Gemini' | 'Antigravity' | null; can: string[] }>;
    ask(ability: string, input: unknown): Promise<unknown>;
    play(html: string, options: {
      title: string; task?: string; data?: unknown; check?: boolean; draft?: unknown;
      onfinish?(result: { passed: boolean; value?: unknown }): void; onsave?(value: unknown): void; onerror?(message: string): void;
    }): { element: HTMLElement; stop(): void };
    pack(library: Library, id: string): Copy;
    parse(raw: string): Copy;
    key(id: string): string;
    saveCopy(data: Copy, previous?: Copy): void;
    readCopy(id: string): Copy;
    progressKey(id: string, copy?: string): string;
    lesson(item: unknown): boolean;
    prerequisiteOrder(lessons: Record<string, { requires?: string[] }>): string[];
    studyStatus(lessons: Library['lessons'], copy?: string): Map<string, {
      saved: Progress | null; passed: boolean; mastered: boolean; fluent: boolean; missing: string[];
    }>;
    points(saved: Progress | null): number;
    practiceSteps(lesson: Lesson, saved: Progress): Step[];
  };
}

export function copies() {
  const saved: Copy[] = [];
  let warning = '';
  try {
    for (const key of Object.keys(localStorage)) {
      const match = /^leporo\.course\.([a-z0-9-]+)\.v1$/.exec(key);
      if (!match) continue;
      try { saved.push(LeporoCourses.readCopy(match[1])); }
      catch { warning = 'A saved course could not be opened. Its data is still on this device.'; }
    }
  } catch {
    warning = 'Storage is unavailable. You can still study, but your work will only last in this tab.';
  }
  return { saved, warning };
}

/** An ID made from a title, with a number when it is taken. */
export function freeId(title: string, taken: (id: string) => boolean) {
  const base = title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').slice(0, 110).replace(/^-|-$/g, '') || 'course';
  let id = base, n = 1;
  while (taken(id)) id = base + '-' + ++n;
  return id;
}

export function lessonIds(course: Copy) {
  return [...new Set(course.courses[course.course].units.flatMap(id => course.units[id].lessons))];
}

export function languageNames(lesson: Lesson) {
  return lesson.languages?.map(id => LeporoCourses.languages[id].name).join(' / ');
}

export function lessonFormat(lesson: Lesson) {
  if (lesson.experience !== 'mixed') return languageNames(lesson);
  const blocks = [...lesson.steps, lesson.held, ...(lesson.reviews ?? [])];
  return [...new Set(blocks.map(step => {
    if (step.experience === 'code') return languageNames(lesson);
    if (step.experience === 'standard') return step.type === 'question' ? 'Questions' : 'Reading';
    return LeporoCourses.experience(lesson, step).name;
  }))].join(' · ');
}

export function schedule(data: Copy, local: boolean, now: number) {
  const status = LeporoCourses.studyStatus(data.lessons, local ? data.course : undefined);
  const lessons = lessonIds(data).map(id => {
    const lesson = data.lessons[id];
    const { saved, passed, mastered, fluent, missing } = status.get(id)!;
    const practice = saved && !saved.check && saved.at === lesson.steps.length ? LeporoCourses.practiceSteps(lesson, saved) : [];
    const assessment = LeporoCourses.assessment(lesson, saved?.variant);
    const plugin = LeporoCourses.experience(lesson, assessment);
    const completed = saved?.check && saved.at === 1 ? saved : null;
    const reviewAt = completed ? completed.reviewAt || 0 : saved?.review || saved?.variant ? 0 : Infinity;
    const mode = reviewAt <= now ? 'review' : completed ? (passed ? 'done' : 'missed')
      : practice.length ? 'repair'
      : saved?.check || saved?.at === lesson.steps.length ? 'check'
      : saved ? 'resume' : 'learn';
    const action = mode === 'review' ? '&review=1' : mode === 'check' ? '&check=1' : mode === 'repair' ? '&practice=1' : '';
    const link = 'lesson.html?lesson=' + id + '&from=' + (local ? 'copy/' : 'app/') + data.course;
    const label = mode === 'resume' ? 'Step ' + (saved!.at + 1) + ' of ' + lesson.steps.length :
      mode === 'repair' ? 'Correct mistakes' :
      mode === 'missed' ? 'Try again ' + date(reviewAt) : mode === 'done' ? 'Review ' + date(reviewAt) :
      mode === 'review' ? 'Review due' : mode === 'check' ? 'Independent check' : 'New';
    const remaining = mode === 'learn' ? lesson.steps.length : mode === 'resume' ? lesson.steps.length - saved!.at :
      mode === 'repair' ? practice.length - (saved?.drill?.at || 0) : 1;
    let task = plugin;
    if (mode === 'learn' || mode === 'resume' || mode === 'repair') task = LeporoCourses.experience(lesson);
    if (mode === 'review' && completed) {
      const variant = LeporoCourses.nextVariant(lesson, completed);
      task = LeporoCourses.experience(lesson, LeporoCourses.assessment(lesson, variant));
    }
    return { id, title: lesson.title, experience: task.id === 'standard' || task.id === 'mixed' ? '' : task.name, format: lessonFormat(lesson),
      label, mode, href: link + action, practice: link + '&practice=1', reviewAt, passed, mastered, fluent, missing,
      requires: lesson.requires || [], streak: saved?.streak || 0, xp: LeporoCourses.points(saved), practiced: !!saved?.drills, practicing: !!saved?.drill,
      remaining, updatedAt: saved?.updatedAt || 0, attemptedAt: saved?.attemptedAt || 0 } as const;
  });
  const ready = lessons.filter(l => !l.missing.length);
  const firstReview = ready.reduce((a, b) => a.reviewAt <= b.reviewAt ? a : b);
  const next = firstReview.reviewAt <= now ? firstReview : ready.find(l => l.mode === 'check') ||
    ready.find(l => l.mode === 'repair') || ready.find(l => l.mode === 'missed' && !l.practiced) ||
    ready.find(l => l.mode === 'resume') || ready.find(l => l.mode === 'learn') || firstReview;
  return { lessons, next };
}

export function date(time: number) {
  const date = new Date(time);
  return date.toLocaleDateString('en', { month: 'short', day: 'numeric',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

export function library(now: number) {
  const { saved, warning } = copies();
  const all = [...saved, ...Object.keys(LEPORO_LIBRARY.courses).map(id => LeporoCourses.pack(LEPORO_LIBRARY, id))];
  const courses = all.map((data, i) => {
    const local = i < saved.length, id = data.course, key = (local ? 'copy=' : 'course=') + id;
    const entry = data.courses[id], progress = schedule(data, local, now);
    const passed = progress.lessons.filter(lesson => lesson.passed).length;
    return { ...progress, data, local, id, key, entry, passed, href: 'app.html?' + key };
  });
  return { courses, warning };
}
export type Course = ReturnType<typeof library>['courses'][number];
export type Task = Course['next'];
