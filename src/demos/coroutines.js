import { CoroutineScheduler } from '../lib/scheduler.js';

export async function runCoroutineDemo(emit) {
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
  emit('[coro] round-robin order=' + order.join(' '));
  emit('[coro] stats created=' + stats.created + ' steps=' + stats.steps + ' completed=' + stats.completed);

  const events = [];
  const waiting = new CoroutineScheduler();
  waiting.spawn('timer', function* () {
    events.push('X1');
    yield new Promise((resolve) => setTimeout(resolve, 20));
    events.push('X2');
  });
  await waiting.run();
  emit('[coro] promise-yield events=' + events.join(' -> '));
  return { order, events, stats };
}
