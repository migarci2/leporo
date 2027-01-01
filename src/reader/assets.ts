import { readFileSync } from 'node:fs';

const base64 = (file: string) => readFileSync('brand/' + file).toString('base64');
export const icon = (file: string) => 'data:image/svg+xml;base64,' + base64(file);
export const tokens = readFileSync('brand/tokens.css', 'utf8').replace(
  /url\("([^"]+)"\)/g, (_, file) => 'url(data:font/woff2;base64,' + base64(file) + ')'
);
