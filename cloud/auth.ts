import { check, owner, Problem, type Env, type GitHub } from './github.ts';

const utf8 = new TextEncoder();
const lifetime = 30 * 24 * 3600;
const fallback = '/community.html';

export function base64(bytes: Uint8Array) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}

export function decode(text: string) {
  return Uint8Array.from(atob(text), c => c.charCodeAt(0));
}

function url64(bytes: Uint8Array) {
  return base64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function destination(value: string | null, origin: string) {
  if (!value || value.length > 1500 || !/^\/(?!\/)/.test(value) || /[\\\s]|%2f|%5c|%0[ad]/i.test(value)) return fallback;
  const url = new URL(value, origin);
  return url.origin === origin && !url.pathname.startsWith('//') ? url.pathname + url.search + url.hash : fallback;
}

export type Session = { login: string; token: string; write: boolean; name?: string };

export function authentication(request: Request, env: Env, gh: GitHub) {
  const { origin, host, hostname, protocol, searchParams } = new URL(request.url);
  const local = !!env.LEPORO_GITHUB_TOKEN;
  const loopback = hostname === '127.0.0.1' || hostname === 'localhost';
  if (local && ((!loopback && hostname !== '[::1]') || (request.headers.has('host') && request.headers.get('host') !== host))) {
    throw new Problem('forbidden', 403);
  }
  const secure = !(protocol === 'http:' && loopback);
  const prefix = (secure ? '__Host-' : '') + 'leporo';
  const client_id = env.GITHUB_CLIENT_ID;
  const redirect_uri = origin + '/api/callback';
  const signin = !local && !!(client_id && env.GITHUB_CLIENT_SECRET && env.SESSION_KEY)
    && (protocol === 'https:' || loopback);

  function cookie(key: string, value: string, age: number) {
    return prefix + key + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + age + (secure ? '; Secure' : '');
  }

  async function cipher() {
    const key = decode(env.SESSION_KEY!);
    check(key.length === 32);
    return crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']);
  }

  async function seal(key: string, data: object, age: number) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const input = JSON.stringify({ ...data, expires: Date.now() + age * 1000 });
    const encrypted = await crypto.subtle.encrypt({
      name: 'AES-GCM', iv, additionalData: utf8.encode(origin + '/' + key)
    }, await cipher(), utf8.encode(input));
    return cookie(key, base64(iv) + base64(new Uint8Array(encrypted)), age);
  }

  async function unseal(key: string) {
    if (!signin) return null;
    const pair = request.headers.get('cookie')?.split(/;\s*/).find(p => p.startsWith(prefix + key + '='));
    if (!pair) return null;
    try {
      const encoded = pair.slice(pair.indexOf('=') + 1);
      const data = decode(encoded);
      if (base64(data) !== encoded) return null;
      const plain = await crypto.subtle.decrypt({
        name: 'AES-GCM', iv: data.slice(0, 12), additionalData: utf8.encode(origin + '/' + key)
      }, await cipher(), data.slice(12));
      const value = JSON.parse(new TextDecoder().decode(plain));
      return value.expires > Date.now() ? value : null;
    } catch { return null; }
  }

  async function identity(token: string, scopes?: string): Promise<Session> {
    const user = await gh('/user', { token });
    check(typeof user.login === 'string' && owner.test(user.login));
    const permissions = scopes ?? user.scopes;
    const write = permissions == null ? local : /(?:^|[, ])(?:public_repo|repo)(?:[, ]|$)/.test(permissions);
    return { token, login: user.login, name: typeof user.name === 'string' ? user.name : undefined, write };
  }

  async function session(): Promise<Session | null> {
    return local ? identity(env.LEPORO_GITHUB_TOKEN!) : unseal('');
  }

  async function redirect(callback: boolean) {
    if (!signin) throw new Problem('forbidden', 403, 'Use a server with GitHub sign-in enabled.');
    const write = searchParams.get('write') === '1';
    if (!callback) {
      check(!searchParams.has('write') || ['0', '1', ''].includes(searchParams.get('write')!));
      const state = url64(crypto.getRandomValues(new Uint8Array(24)));
      const verifier = url64(crypto.getRandomValues(new Uint8Array(32)));
      const challenge = await crypto.subtle.digest('SHA-256', utf8.encode(verifier));
      const params = new URLSearchParams({
        client_id: client_id!, redirect_uri, state, scope: write ? 'public_repo' : '',
        code_challenge_method: 'S256', code_challenge: url64(new Uint8Array(challenge))
      });
      const location = (env.GITHUB_WEB || 'https://github.com') + '/login/oauth/authorize?' + params;
      const target = destination(searchParams.get('return'), origin);
      return new Response(null, { status: 302, headers: {
        location, 'set-cookie': await seal('-oauth', { state, verifier, target, write }, 600)
      } });
    }
    const flow = await unseal('-oauth');
    const code = searchParams.get('code');
    check(flow && flow.state === searchParams.get('state') && code && /^[\w.-]{1,512}$/.test(code));
    const result = await gh('/login/oauth/access_token', {
      oauth: true, method: 'POST',
      body: { client_id, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri, code_verifier: flow.verifier }
    });
    if (typeof result.access_token !== 'string' || !result.access_token) throw new Problem('signin', 401);
    const person = await identity(result.access_token, result.scope);
    person.write = flow.write && person.write;
    const response = new Response(null, { status: 302, headers: { location: flow.target } });
    response.headers.append('set-cookie', await seal('', person, lifetime));
    response.headers.append('set-cookie', cookie('-oauth', '', 0));
    return response;
  }

  function logout() {
    const response = Response.json({});
    response.headers.append('set-cookie', cookie('', '', 0));
    response.headers.append('set-cookie', cookie('-oauth', '', 0));
    return response;
  }

  return { local, signin, session, redirect, logout };
}
