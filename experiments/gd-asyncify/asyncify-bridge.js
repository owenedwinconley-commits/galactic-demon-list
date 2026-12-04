// Experimental single-continuation bridge; not a production game runtime.
function createAsyncifyBridge(stackBytes = 2 * 1024 * 1024) {
  let raw, active = null, suspended = null, mode = "normal";
  const asyncNames = /^(gd_boot|gd_worker_entry|main|__main_argc_argv)$/;
  function alloc() {
    const ptr = raw.malloc(stackBytes + 8) >>> 0;
    if (!ptr) throw Error("Cannot allocate Asyncify stack");
    const view = new DataView(raw.memory.buffer);
    view.setUint32(ptr, ptr + 8, true);
    view.setUint32(ptr + 4, ptr + 8 + stackBytes, true);
    return ptr;
  }
  function fail(task, error) {
    if (suspended === task) suspended = null;
    task.reject(error);
  }
  function drive(task, rewind) {
    if (active) throw Error("Reentrant continuation");
    active = task;
    try {
      if (rewind) {
        mode = "rewind";
        raw.asyncify_start_rewind(task.ptr);
      }
      const result = task.fn(...task.args);
      if (mode === "unwind") {
        raw.asyncify_stop_unwind();
        mode = "normal";
        suspended = task;
        return;
      }
      if (mode !== "normal") throw Error("Asyncify rewind did not reach its import");
      if (suspended === task) suspended = null;
      if (task.ptr) raw.free(task.ptr);
      task.ptr = 0;
      task.resolve(result);
    } catch (e) {
      // A trapped continuation may have damaged native state. Do not attempt to resume it.
      fail(task, e);
    } finally { active = null; }
  }
  function handleSleep(start) {
    if (!active) throw Error("Suspension outside an Asyncify entry");
    const task = active;
    if (mode === "rewind") {
      raw.asyncify_stop_rewind();
      mode = "normal";
      suspended = null;
      if (task.error) throw task.error;
      return task.value;
    }
    if (mode !== "normal" || suspended) throw Error("Overlapping Asyncify continuations are unsupported by this prototype");
    let synchronous = true, settled = false;
    const complete = (value, error) => {
      if (settled) return;
      settled = true;
      task.value = value;
      task.error = error;
      if (!synchronous) queueMicrotask(() => drive(task, true));
    };
    start(v => complete(v, null), e => complete(undefined, e));
    synchronous = false;
    if (settled) {
      if (task.error) throw task.error;
      return task.value;
    }
    if (!task.ptr) task.ptr = alloc();
    mode = "unwind";
    raw.asyncify_start_unwind(task.ptr);
    return 0;
  }
  function makeAsyncFunction(fn) {
    return (...args) => {
      if (active || suspended) return Promise.reject(Error("Concurrent game entries require a multi-continuation runtime"));
      return new Promise((resolve, reject) => drive({ fn, args, resolve, reject, ptr: 0 }, false));
    };
  }
  return {
    instrumentWasmImports() {},
    instrumentFunction(fn) { return fn; },
    instrumentWasmExports(exports) {
      raw = exports;
      for (const name of ["malloc","free","memory","asyncify_start_unwind","asyncify_stop_unwind","asyncify_start_rewind","asyncify_stop_rewind"]) {
        if (!(name in exports)) throw Error("Missing Asyncify ABI: " + name);
      }
      const ret = {};
      for (const [name, value] of Object.entries(exports)) ret[name] =
        typeof value === "function" && asyncNames.test(name) ? makeAsyncFunction(value) : value;
      return ret;
    },
    isAsyncExport() { return false; },
    makeAsyncFunction,
    handleSleep,
    handleAsync(start) { return handleSleep((ok, bad) => Promise.resolve().then(start).then(ok, bad)); }
  };
}
