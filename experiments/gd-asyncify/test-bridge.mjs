import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const source = fs.readFileSync(new URL("./asyncify-bridge.js", import.meta.url), "utf8");
const create = vm.runInThisContext(source + "\ncreateAsyncifyBridge");
const runtime = create(4096);
let api, launched, count = 0;
const imports = {env:{
  sleep(value) { return runtime.handleSleep(ok => { count++; setTimeout(() => ok(value), value === 10 ? 8 : 2); }); },
  launch(value) { launched = api.gd_worker_entry(value); }
}};
const {instance} = await WebAssembly.instantiate(fs.readFileSync(process.argv[2]), imports);
api = runtime.instrumentWasmExports(instance.exports);
const main = api.gd_boot(12);
const other = api.gd_worker_entry(200);
assert.equal(api.gd_worker_entry(200), other);
await assert.rejects(api.gd_boot(1), /already running/);
assert.deepEqual(await Promise.all([main, launched, other]), [42,130,230]);
assert.equal(count,6);
assert.equal(api.emscripten_stack_get_current(),60000);
assert.equal(await api.gd_boot(2),32);
assert.equal(await launched,130);
assert.equal(count,10);
assert.equal(api.emscripten_stack_get_current(),60000);
console.log("Main/worker overlaps, deferred native launch, separate stack memory, repeated suspensions and deduplication passed.");
