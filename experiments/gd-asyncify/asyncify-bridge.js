// Experimental cooperative multi-continuation runtime. No JSPI.
function createAsyncifyBridge(stackBytes = 2 * 1024 * 1024) {
  let raw, active = null, mode = "normal", boot = null, broken = null;
  const workers = new Map();
  const asyncNames = /^(gd_boot|gd_worker_entry|main|__main_argc_argv)$/;
  const asyncExports = new Set();
  const getSP = () => raw.emscripten_stack_get_current() >>> 0;
  const setSP = sp => raw._emscripten_stack_restore(sp);
  function allocate(bytes) {
    const ptr = raw.malloc(bytes) >>> 0;
    if (!ptr) throw Error("Cannot allocate continuation memory");
    return ptr;
  }
  function allocContinuation() {
    const ptr = allocate(stackBytes + 8);
    const view = new DataView(raw.memory.buffer);
    view.setUint32(ptr, ptr + 8, true);
    view.setUint32(ptr + 4, ptr + 8 + stackBytes, true);
    return ptr;
  }
  function release(task) {
    if (task.worker) workers.delete(task.key);
    else if (boot === task) boot = null;
  }
  function drive(task, rewind) {
    if (task.done) return;
    if (broken) { task.done = true; release(task); task.reject(broken); return; }
    if (active) { setTimeout(() => drive(task, rewind), 0); return; }
    let hostSP = getSP();
    let result, error, suspended = false;
    active = task;
    try {
      if (task.worker) {
        if (!task.nativeBase) {
          task.nativeBase = allocate(stackBytes + 16);
          task.nativeSP = ((task.nativeBase + stackBytes + 16) & ~15) >>> 0;
        }
        setSP(task.nativeSP);
      } else if (rewind) {
        setSP(task.nativeSP);
      }
      if (rewind) {
        mode = "rewind";
        raw.asyncify_start_rewind(task.ptr);
      }
      result = task.fn(...task.args);
      if (mode === "unwind") {
        raw.asyncify_stop_unwind();
        mode = "normal";
        task.nativeSP = getSP();
        suspended = true;
      } else if (mode !== "normal") {
        throw Error("Asyncify rewind did not reach its import");
      }
    } catch(e) {
      error = e;
      broken = e;
      // A native trap is fatal to this experimental runtime; never replay it.
      try {
        if (mode === "unwind") raw.asyncify_stop_unwind();
        else if (mode === "rewind") raw.asyncify_stop_rewind();
      } catch {}
      mode = "normal";
    } finally {
      if (task.worker) setSP(hostSP);
      active = null;
    }
    if (suspended) return;
    task.done = true;
    release(task);
    if (error) { task.reject(error); return; }
    if (task.ptr) raw.free(task.ptr);
    if (task.nativeBase) raw.free(task.nativeBase);
    task.resolve(result);
  }
  function handleSleep(start) {
    if (!active) throw Error("Suspension outside an Asyncify entry");
    const task = active;
    if (mode === "rewind") {
      raw.asyncify_stop_rewind();
      mode = "normal";
      if (task.error) throw task.error;
      return task.value;
    }
    if (mode !== "normal") throw Error("Unexpected nested Asyncify suspension");
    let synchronous = true, settled = false;
    const complete = (value, error) => {
      if (settled || task.done) return;
      settled = true;
      task.value = value;
      task.error = error;
      if (!synchronous) setTimeout(() => drive(task, true), 0);
    };
    start(v => complete(v, null), e => complete(undefined, e));
    synchronous = false;
    if (settled) {
      if (task.error) throw task.error;
      return task.value;
    }
    if (!task.ptr) task.ptr = allocContinuation();
    // Reinitialize header on every unwind; Binaryen updates the cursor during replay.
    const view = new DataView(raw.memory.buffer);
    view.setUint32(task.ptr, task.ptr + 8, true);
    view.setUint32(task.ptr + 4, task.ptr + 8 + stackBytes, true);
    mode = "unwind";
    raw.asyncify_start_unwind(task.ptr);
    return 0;
  }
  function makeAsyncFunction(fn, name = "gd_boot") {
    return (...args) => {
      if (broken) return Promise.reject(broken);
      const worker = name === "gd_worker_entry", key = args[0];
      if (worker && workers.has(key)) return workers.get(key).promise;
      if (!worker && boot) return Promise.reject(Error("Game main entry already running"));
      let resolve, reject;
      const promise = new Promise((ok,bad) => { resolve=ok; reject=bad; });
      const task = {fn,args,resolve,reject,promise,worker,key,ptr:0,nativeBase:0,nativeSP:0,done:false};
      if (worker) workers.set(key,task); else boot=task;
      // Worker starts can originate inside a synchronous native import.
      if (active || worker) setTimeout(() => drive(task,false),0);
      else drive(task,false);
      return promise;
    };
  }
  return {
    instrumentWasmImports() {},
    instrumentFunction(fn) { return fn; },
    instrumentWasmExports(exports) {
      raw = exports;
      for (const name of ["malloc","free","memory","emscripten_stack_get_current","_emscripten_stack_restore","asyncify_start_unwind","asyncify_stop_unwind","asyncify_start_rewind","asyncify_stop_rewind"]) {
        if (!(name in exports)) throw Error("Missing Asyncify ABI: " + name);
      }
      const ret = {};
      for (const [name,value] of Object.entries(exports)) {
        if (typeof value === "function" && asyncNames.test(name)) {
          ret[name] = makeAsyncFunction(value,name);
          asyncExports.add(value);
          asyncExports.add(ret[name]);
        } else ret[name] = value;
      }
      return ret;
    },
    isAsyncExport(fn) { return asyncExports.has(fn); },
    makeAsyncFunction,
    handleSleep,
    handleAsync(start) { return handleSleep((ok,bad) => Promise.resolve().then(start).then(ok,bad)); }
  };
}
