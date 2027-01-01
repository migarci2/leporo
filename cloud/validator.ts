import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type {} from '../src/app/model.ts';

// Node imports the trusted classic script as ESM. Wrangler aliases this file to the same module built ahead of time.
const source = readFileSync(new URL('../site/courses.js', import.meta.url), 'utf8') + '\nexport default LeporoCourses;\n';
if (import.meta.main) {
  mkdirSync(new URL('dist/', import.meta.url), { recursive: true });
  writeFileSync(new URL('dist/courses.js', import.meta.url), source);
}
const courses: typeof LeporoCourses = (await import('data:text/javascript,' + encodeURIComponent(source))).default;
export default courses;
