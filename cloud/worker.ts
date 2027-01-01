import { handle, headers, type Env } from './api.ts';

export default {
  async fetch(request: Request, env: Env & { ASSETS: { fetch(request: Request): Promise<Response> } }) {
    const url = new URL(request.url);
    if (/^\/api(?:\/|$)/.test(url.pathname) || request.method !== 'GET') {
      return handle(request, { ...env, LEPORO_GITHUB_TOKEN: undefined });
    }
    if (url.pathname === '/') url.pathname = '/index.html';
    const asset = await env.ASSETS.fetch(new Request(url, request));
    const response = new Response(asset.body, asset);
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
    return response;
  }
};
