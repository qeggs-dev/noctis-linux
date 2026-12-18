/**
 * Cooperative coroutines on top of JavaScript generators.
 *
 * A yielded non-promise puts the coroutine at the back of the ready queue
 * (round robin). A yielded thenable parks it until the promise settles.
 * This is pure JS; it does not need an OS thread and is not preemptive.
 */
export class CoroutineScheduler {
  constructor() {
    this.records = new Map();
    this.queue = [];
    this.pendingPromises = 0;
    this.nextCid = 1;
    this.stats = { created: 0, steps: 0, switches: 0, completed: 0, failed: 0 };
  }

  spawn(name, generatorFunction, ...args) {
    const iterator = generatorFunction(...args);
    if (!iterator || typeof iterator.next !== 'function') {
      throw new TypeError('spawn needs a generator function');
    }
    const record = {
      cid: this.nextCid++,
      name: String(name),
      state: 'ready',
      steps: 0,
      yields: 0,
      iterator,
    };
    record.promise = new Promise((resolve, reject) => {
      record.resolve = resolve;
      record.reject = reject;
    });
    record.promise.catch(() => {});
    this.records.set(record.cid, record);
    this.stats.created += 1;
    this.queue.push(record);
    return record;
  }

  fail(record, error) {
    record.state = 'failed';
    record.error = error;
    this.stats.failed += 1;
    record.reject(error);
  }

  async run() {
    while (this.queue.length > 0 || this.pendingPromises > 0) {
      if (this.queue.length === 0) {
        await new Promise((resolve) => setImmediate(resolve));
        continue;
      }
      const record = this.queue.shift();
      if (record.state !== 'ready') continue;
      record.state = 'running';
      this.stats.steps += 1;
      record.steps += 1;
      this.stats.switches += 1;
      let step;
      try {
        step = record.iterator.next();
      } catch (error) {
        this.fail(record, error);
        continue;
      }
      if (step.done) {
        record.state = 'done';
        record.result = step.value;
        this.stats.completed += 1;
        record.resolve(step.value);
        continue;
      }
      record.yields += 1;
      const yielded = step.value;
      if (yielded && typeof yielded.then === 'function') {
        record.state = 'waiting';
        this.pendingPromises += 1;
        Promise.resolve(yielded).then(
          () => {
            this.pendingPromises -= 1;
            record.state = 'ready';
            this.queue.push(record);
          },
          (error) => {
            this.pendingPromises -= 1;
            this.fail(record, error);
          },
        );
      } else {
        record.state = 'ready';
        this.queue.push(record);
      }
    }
    return this.stats;
  }
}
