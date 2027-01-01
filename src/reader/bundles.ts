import { buildSync } from 'esbuild';
import { languages } from '../experiences/code.js';

// The standalone reader and the library load the same trusted plugins, even over file://.
export const courses = buildSync({
  entryPoints: ['src/courses.js'], globalName: 'LeporoCourses', loader: { '.html': 'text' },
  bundle: true, minify: true, write: false, target: 'es2022'
}).outputFiles[0].text;

export const runners = Object.keys(languages).map(id => ({
  id,
  source: buildSync({
    entryPoints: ['src/experiences/runners/' + id + '.js'], loader: { '.wasm': 'binary' },
    // Classic blob workers also run from a downloaded lesson.html.
    bundle: true, minify: true, format: 'iife', define: { 'import.meta.url': 'self.location.href' },
    write: false, target: 'es2022'
  }).outputFiles[0].text
}));
