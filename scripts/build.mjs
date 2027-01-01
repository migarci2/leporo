import { execFileSync } from 'node:child_process';
import { readFile, readdir, copyFile, lstat } from 'node:fs/promises';
import { build as bundle } from 'esbuild';

process.env.ASTRO_TELEMETRY_DISABLED = '1';
const { build } = await import('astro');
await build({ logLevel: 'warn' });
const python = (...args) => execFileSync('python3', args, { stdio: 'inherit' });
python('-m', 'cli.server');
// Classic scripts keep the app usable from an unzipped copy without a web server.
for (const [source, outfile] of [['src/app/main.tsx', 'dist/site/app.js'],
  ['src/community/main.tsx', 'dist/site/community.js'], ['extension/panel.jsx', 'dist/chrome/panel.js']]) {
  await bundle({
    entryPoints: [source], outfile, bundle: true, jsx: 'automatic', jsxImportSource: 'preact',
    format: 'iife', target: 'es2022', minify: true, legalComments: 'inline'
  });
}
python('scripts/extension.py');
python('examples/check.py', '--write', '--output', 'dist');

const pages = (await readdir('dist')).filter(name => name.endsWith('.html'));
const check = process.argv.includes('--check');
for (const name of [...pages, 'site/app.js', 'site/community.js', 'site/courses.js', 'site/library.js', 'site/leporo-chrome.zip']) {
  const stat = await lstat(name).catch(error => { if (error.code !== 'ENOENT') throw error; });
  if (stat && !stat.isFile()) throw new Error('Expected a regular file at ' + name);
  const compiled = 'dist/' + name;
  if (stat && (await readFile(compiled)).equals(await readFile(name))) continue;
  if (check) {
    console.error(name + ' is out of date. Run npm run build.');
    process.exitCode = 1;
  } else {
    await copyFile(compiled, name);
    console.log('Updated ' + name);
  }
}
