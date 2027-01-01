import binary from '@micropython/micropython-webassembly-pyscript/micropython.wasm';
import { runner } from './worker.js';

// Use the bare WASM module. The PyScript loader would expose the host's JS objects to Python.
runner(async source => {
  const module = await WebAssembly.compile(binary);
  return input => solve(module, source, input);
});

// Each case gets fresh globals, even if the previous call mutated its inputs or module state.
function solve(module, source, input) {
  const jump = Symbol(), decoder = new TextDecoder(), output = new Uint8Array(140000);
  let length = 0;
  const env = {
    _emscripten_throw_longjmp() { throw jump; },
    mp_js_ticks_ms: () => performance.now(),
    mp_js_time_ms: () => Date.now(),
    mp_js_random_u32: () => Math.random() * 2 ** 32,
    emscripten_resize_heap: () => 0,
    fd_write(_fd, vectors, count, written) {
      const words = new Uint32Array(vm.memory.buffer);
      const start = length;
      for (let i = 0; i < count; i++) {
        const offset = vectors / 4 + 2 * i, size = words[offset + 1];
        if (length + size > output.length) throw new Error('Too much output. Print less or return a smaller value.');
        output.set(new Uint8Array(vm.memory.buffer, words[offset], size), length);
        length += size;
      }
      words[written / 4] = length - start;
      return 0;
    }
  };
  for (const {name} of WebAssembly.Module.imports(module)) {
    if (name.startsWith('invoke_')) {
      // Emscripten uses these indirect calls for Python exceptions.
      env[name] = (index, ...args) => {
        const stack = vm.emscripten_stack_get_current();
        try { return vm.__indirect_function_table.get(index)(...args); }
        catch (error) {
          if (error !== jump) throw error;
          vm._emscripten_stack_restore(stack);
          vm.setThrew(1, 0);
        }
      };
    } else if (name.startsWith('__syscall_')) {
      env[name] = () => -44; // ENOENT, including module searches.
    } else if (!Object.hasOwn(env, name)) {
      env[name] = () => { throw new Error('This operation is unavailable in the Python editor.'); };
    }
  }
  const vm = new WebAssembly.Instance(module, {env, wasi_snapshot_preview1: env}).exports;
  vm.emscripten_stack_init();
  vm.__wasm_call_ctors();
  vm.mp_js_init(2048, 2 * 1024 * 1024);
  vm.proxy_c_init();
  const result = vm.malloc(12);
  function execute(program, harness = false) {
    const bytes = new TextEncoder().encode(program + '\0'), ptr = vm.malloc(bytes.length);
    if (!ptr) throw new Error('The Python editor ran out of memory.');
    new Uint8Array(vm.memory.buffer, ptr, bytes.length).set(bytes);
    vm.mp_js_do_exec(ptr, bytes.length - 1, result);
    vm.free(ptr);
    const [type, size, address] = new Int32Array(vm.memory.buffer, result, 3);
    if (type === -1) {
      const error = decoder.decode(new Uint8Array(vm.memory.buffer, address, size));
      const message = error.slice(error.indexOf('\x04') + 1).trim();
      throw new Error(harness ? message.replace('  File "<stdin>", line 2, in <module>\n', '') : message);
    }
  }
  execute(source);
  execute(`import json\nprint("\\n" + json.dumps(solve(json.loads(${JSON.stringify(JSON.stringify(input))}))))`, true);
  const text = decoder.decode(output.subarray(0, length)).trimEnd();
  const split = text.lastIndexOf('\n');
  return [JSON.parse(text.slice(split + 1)), text.slice(0, split)];
}
