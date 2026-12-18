import { createRequire } from 'node:module';
import { parentPort, workerData, threadId } from 'node:worker_threads';

const require = createRequire(import.meta.url);
const native = require('/usr/lib/noctis/native/noctis_native.node');

const { label, shared, iterations } = workerData;
if (shared) Atomics.add(new Int32Array(shared), 0, 1);
let sum = 0;
for (let i = 0; i < iterations; i += 1) sum += i;
parentPort.postMessage({ label, threadId, sum, tid: native.gettid(), pid: native.getpid() });
