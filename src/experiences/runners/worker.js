// Inputs cross the interpreter boundary as JSON. The answer key stays in the reader.
export function runner(compile) {
  self.onmessage = async ({data: {source, inputs}}) => {
    try {
      const solve = await compile(source);
      const results = [];
      let log = '';
      for (const input of inputs) {
        const [value, printed] = solve(input);
        if (value == null) throw new Error('Return a value from solve(value). Printing alone does not return a result.');
        const result = JSON.stringify(value);
        if (result.length > 131072) throw new Error('That result is too large. Return a smaller value.');
        results.push(result);
        log = (log + printed).slice(0, 4096);
      }
      postMessage({results, log: log.trimEnd()});
    } catch (error) {
      const name = typeof error?.name === 'string' && error.name !== 'Error' ? error.name + ': ' : '';
      const detail = typeof error?.message === 'string' ? error.message : error;
      const message = typeof detail === 'string' && detail.trim() ? detail : 'The program stopped without a result.';
      postMessage({error: (name + message).slice(0, 2000)});
    }
  };
}
