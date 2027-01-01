import { useEffect, useRef } from 'preact/hooks';
import { api, signin, type Me } from './api';
import { Avatar } from './Hare';
import { personLink } from './route';

/** The same account in Community and in the app. Without a server there is nothing to sign in to. */
export function Account({ me }: { me?: Me | null }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const box = menu.current;
      if (!box?.open || event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (event instanceof KeyboardEvent) box.querySelector('summary')!.focus();
      else if (event.type === 'pointerdown' && box.contains(event.target as Node)) return;
      box.open = false;
    };
    const types = ['pointerdown', 'keydown', 'hashchange'];
    types.forEach(type => addEventListener(type, close));
    return () => types.forEach(type => removeEventListener(type, close));
  }, []);
  if (!me?.person) return me?.signin ? <button type="button" class="button" onClick={() => signin()}>Sign in</button> : null;
  const { login } = me.person;
  return <details class="account" ref={menu}><summary aria-label={'Account ' + login}><Avatar login={login} size={2} /></summary>
    <div>
      <a href={'community.html' + personLink(login)}>{login}</a>
      <a href="app.html?courses">My courses</a>
      <a href="community.html#new">New course</a>
      {!me.local && <button type="button" onClick={async () => { await api('logout', 'POST'); location.reload(); }}>Sign out</button>}
    </div>
  </details>;
}
