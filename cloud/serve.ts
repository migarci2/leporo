import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, resolve } from 'node:path';
import { ReadableStream as WebStream } from 'node:stream/web';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { handle, headers, type Env } from './api.ts';
import { take, type Use } from './gemini.ts';
import { messages } from './github.ts';

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '': 'text/plain; charset=utf-8'
};

interface Options { host?: string; port?: number; root?: string; env?: Env; gh?: boolean }

export async function startServer({
  host = '127.0.0.1', port = 4400, root = fileURLToPath(new URL('../dist/', import.meta.url)),
  env = {}, gh = false
}: Options = {}) {
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(host);
  if (!loopback && (gh || env.LEPORO_GITHUB_TOKEN)) throw new Error('Local mode requires a loopback address.');
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Choose a port from 0 to 65535.');
  if (gh) {
    let token;
    try {
      token = execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch { /* Never include command output in startup errors. */ }
    if (!token) throw new Error('Sign in with gh before using --gh.');
    env = { ...env, LEPORO_GITHUB_TOKEN: token };
  }
  // ponytail: one process counts in memory, so a restart starts the day again. Keep it on disk if that matters.
  let use: Use | undefined;
  const meter = async (who: string, cost: number, total: number) => {
    const next = take(use, who, cost, total);
    use = next ?? use;
    return !!next;
  };
  env = { meter, ...env };

  const localHosts = ['localhost', host === '::1' ? '[::1]' : '127.0.0.1'];
  const server = createServer(async (req, res) => {
    function reject(code: 'forbidden' | 'invalid') {
      res.writeHead(code === 'forbidden' ? 403 : 400, { ...headers, 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { code, message: messages[code] } }));
    }
    const authority = req.headers.host ?? '';
    const target = req.url ?? '';
    const portSuffix = req.socket.localPort === 80 ? '' : ':' + req.socket.localPort;
    if (!/^(?:[\w.-]+|\[[a-f\d:]+\])(?::\d+)?$/i.test(authority) ||
        (loopback && !localHosts.some(name => authority === name + portSuffix))) {
      return reject('forbidden');
    }
    if (!target.startsWith('/') || target.startsWith('//')) return reject('invalid');
    if (req.method === 'TRACE' || req.method === 'TRACK') return reject('forbidden');
    const path = target.split('?', 1)[0];
    const api = path === '/api' || path.startsWith('/api/');
    try {
      if (api) {
        const protocol = !loopback && req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
        const init = {
          method: req.method, headers: req.headers as HeadersInit, duplex: 'half',
          body: req.method === 'GET' || req.method === 'HEAD' ? undefined :
            WebStream.from(req.iterator({ destroyOnReturn: false })) as ReadableStream
        };
        const response = await handle(new Request(protocol + '://' + authority + target, init), env);
        // Drain rejected uploads without cancelling the connection before sending the error.
        req.resume();
        const data = Buffer.from(await response.arrayBuffer());
        response.headers.forEach((value, key) => {
          res.setHeader(key, key === 'set-cookie' ? response.headers.getSetCookie() : value);
        });
        return res.writeHead(response.status).end(data);
      }

      if (req.method !== 'GET') return reject('forbidden');
      const parts = path === '/' ? ['index.html'] : decodeURIComponent(path.slice(1)).split('/');
      if (parts.some(part => !part || part.startsWith('.') || /[\\:\0]/.test(part))) {
        return res.writeHead(404, headers).end();
      }
      const file = resolve(root, ...parts);
      if (await realpath(file) !== file || !(await stat(file)).isFile()) return res.writeHead(404, headers).end();
      const data = await readFile(file);
      const type = types[extname(file)] ?? 'application/octet-stream';
      res.writeHead(200, { ...headers, 'content-type': type }).end(data);
    } catch {
      if (api) return reject('invalid');
      res.writeHead(404, headers).end();
    }
  });
  server.listen(port, host === 'localhost' ? '127.0.0.1' : host);
  await once(server, 'listening');
  const address = (server.address() as AddressInfo).port;
  const url = 'http://' + (host.includes(':') ? '[' + host + ']' : host) + ':' + address;
  async function close() {
    const closed = server[Symbol.asyncDispose]();
    server.closeAllConnections();
    await closed;
  }
  return { url, close };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { port: { type: 'string' }, gh: { type: 'boolean' } } });
  const { HOST, PORT, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, SESSION_KEY, GITHUB_API,
    GITHUB_WEB, GITHUB_RAW, LEPORO_GITHUB_TOKEN, GEMINI_API, GEMINI_API_KEY, GEMINI_MODEL,
    GEMINI_TTS_MODEL, GEMINI_DAILY } = process.env;
  const env = { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, SESSION_KEY, GITHUB_API, GITHUB_WEB, GITHUB_RAW, LEPORO_GITHUB_TOKEN,
    GEMINI_API, GEMINI_API_KEY, GEMINI_MODEL, GEMINI_TTS_MODEL, GEMINI_DAILY };
  const server = await startServer({ host: HOST, port: Number(values.port ?? PORT ?? 4400), gh: values.gh, env });
  console.log('Open ' + server.url);
}
