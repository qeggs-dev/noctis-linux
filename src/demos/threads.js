import { Worker, threadId } from 'node:worker_threads';

export async function runThreadDemo(emit, options = {}) {
  const iterations = options.iterations ?? 500000;
  const shared = new SharedArrayBuffer(4);
  const workerUrl = new URL('../workers/sum-worker.js', import.meta.url);
  const one = (label) => new Promise((resolve, reject) => {
    const worker = new Worker(workerUrl, { workerData: { label, shared, iterations } });
    let message = null;
    worker.once('message', (value) => { message = value; });
    worker.once('error', reject);
    worker.once('exit', (code) => resolve(Object.assign({ code }, message || {})));
  });
  const results = await Promise.all([one('A'), one('B')]);
  const count = Atomics.load(new Int32Array(shared), 0);
  emit('[thread] main threadId=' + threadId + ' workers=' + results.map((r) => r.label + ':' + r.threadId + ':tid=' + r.tid).join(','));
  emit('[thread] shared counter=' + count + ' sums=' + results.map((r) => r.sum).join(',') + ' exits=' + results.map((r) => r.code).join(','));
  return { results, count, threadId };
}
