import test from 'node:test';
import assert from 'node:assert/strict';
import { CoroutineScheduler } from '../src/lib/scheduler.js';

test('generator coroutines round-robin on every yield', async () => {
  const order = [];
  const scheduler = new CoroutineScheduler();
  const makeWorker = (name) => function* () {
    for (let step = 1; step <= 3; step += 1) {
      order.push(name + step);
      yield;
    }
  };
  scheduler.spawn('A', makeWorker('A'));
  scheduler.spawn('B', makeWorker('B'));
  scheduler.spawn('C', makeWorker('C'));
  const stats = await scheduler.run();
  assert.equal(order.join(' '), 'A1 B1 C1 A2 B2 C2 A3 B3 C3');
  assert.equal(stats.completed, 3);
  assert.equal(stats.steps, 12);
  assert.equal(stats.failed, 0);
});

test('a yielded promise parks one coroutine and resumes it later', async () => {
  const events = [];
  const scheduler = new CoroutineScheduler();
  scheduler.spawn('timer', function* () {
    events.push('X1');
    yield new Promise((resolve) => setTimeout(resolve, 10));
    events.push('X2');
  });
  scheduler.spawn('eager', function* () {
    events.push('E1');
    yield;
    events.push('E2');
  });
  await scheduler.run();
  assert.ok(events.indexOf('X1') < events.indexOf('E1'));
  assert.ok(events.indexOf('E1') < events.indexOf('E2'));
  assert.equal(events.at(-1), 'X2');
  assert.equal(scheduler.records.get(1).state, 'done');
});

test('a throwing generator fails without hanging the scheduler', async () => {
  const scheduler = new CoroutineScheduler();
  scheduler.spawn('boom', function* () {
    yield;
    throw new Error('boom');
  });
  const stats = await scheduler.run();
  assert.equal(stats.failed, 1);
  assert.equal(scheduler.records.get(1).state, 'failed');
  assert.equal(scheduler.records.get(1).error.message, 'boom');
});
