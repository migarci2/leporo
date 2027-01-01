/* What activities keep on this device, so a lesson also works offline. */
async function run(mode, use) {
  const db = await new Promise((done, fail) => {
    const open = indexedDB.open('leporo', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('experiences');
    open.onsuccess = () => done(open.result);
    open.onerror = () => fail(open.error);
  });
  try {
    return await new Promise((done, fail) => {
      const request = use(db.transaction('experiences', mode).objectStore('experiences'));
      request.onsuccess = () => done(request.result);
      request.onerror = () => fail(request.error);
    });
  } finally { db.close(); }
}
/** A page under its repository and commit, or a recording under “voice” and its text. */
export const keep = (name, version, item) => run('readwrite', store => store.put(item, name + '@' + version)).catch(() => { /* It loads again next time. */ });
export const kept = (name, version) => run('readonly', store => store.get(name + '@' + version)).catch(() => undefined);
