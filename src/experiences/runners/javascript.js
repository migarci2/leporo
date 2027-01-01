import variant from '@jitl/quickjs-wasmfile-release-sync';
import binary from '@jitl/quickjs-wasmfile-release-sync/wasm';
import { newQuickJSWASMModuleFromVariant, newVariant } from 'quickjs-emscripten-core';
import { runner } from './worker.js';

runner(async source => {
  const js = await newQuickJSWASMModuleFromVariant(newVariant(variant, {wasmModule: await WebAssembly.compile(binary)}));
  const limits = {memoryLimitBytes: 8 * 1024 * 1024, maxStackSizeBytes: 256 * 1024};
  return input => js.evalCode(`
    "use strict";
    const console = {
      text: "",
      log(...args) {
        this.text = (this.text + args.map(x => typeof x === "string" ? x : JSON.stringify(x)).join(" ") + "\\n").slice(0, 4096);
      }
    };
    ${source}
    ;[solve(${JSON.stringify(input)}), console.text]
  `, limits);
});
