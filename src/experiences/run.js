// One disposable worker per attempt. Only the installed interpreter and the learner's editor are executable.
export async function run(language, source, inputs, signal) {
  const script = document.getElementById('runner-' + language);
  if (!script || typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') {
    throw new Error('This browser cannot run the editor. Open the complete reader in a browser with WebAssembly.');
  }
  const url = URL.createObjectURL(new Blob([script.textContent], {type: 'text/javascript'}));
  let worker, timer;
  return new Promise((resolve, reject) => {
    worker = new Worker(url);
    const fail = message => reject(new Error(message));
    signal.onabort = () => fail('Run stopped. You can edit and try again.');
    timer = setTimeout(() => fail('Time limit reached. Check for a loop that never ends.'), 3000);
    worker.onerror = event => {
      event.preventDefault();
      fail('Could not start the editor. Check that this browser allows workers and WebAssembly.');
    };
    worker.onmessage = ({data}) => data.error ? fail(data.error) : resolve(data);
    worker.postMessage({source, inputs});
  }).finally(() => {
    signal.onabort = null;
    clearTimeout(timer);
    worker?.terminate();
    URL.revokeObjectURL(url);
  });
}
