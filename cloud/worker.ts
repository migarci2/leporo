import { handle, headers, type Env } from './api.ts';
import { take, type Use } from './gemini.ts';

type Fetcher = { fetch(request: Request): Promise<Response> };
type Storage = { get(key: string): Promise<Use | undefined>; put(key: string, value: Use): Promise<void> };
interface Bindings extends Env {
  ASSETS: Fetcher;
  METER: { idFromName(name: string): unknown; get(id: unknown): Fetcher };
}

/** One object counts for every location. Cloudflare holds other requests while it reads and writes. */
export class Meter {
  storage: Storage;
  constructor(state: { storage: Storage }) { this.storage = state.storage; }
  async fetch(request: Request) {
    const { who, cost, total } = await request.json();
    const use = take(await this.storage.get('use'), who, cost, total);
    if (use) await this.storage.put('use', use);
    return Response.json(!!use);
  }
}

export default {
  async fetch(request: Request, env: Bindings) {
    const url = new URL(request.url);
    if (/^\/api(?:\/|$)/.test(url.pathname) || request.method !== 'GET') {
      const meter = async (who: string, cost: number, total: number) => {
        const counter = env.METER.get(env.METER.idFromName('gemini'));
        return (await counter.fetch(new Request(url.origin, { method: 'POST', body: JSON.stringify({ who, cost, total }) }))).json();
      };
      return handle(request, { ...env, LEPORO_GITHUB_TOKEN: undefined, meter });
    }
    if (url.pathname === '/') url.pathname = '/index.html';
    const asset = await env.ASSETS.fetch(new Request(url, request));
    const response = new Response(asset.body, asset);
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
    return response;
  }
};
