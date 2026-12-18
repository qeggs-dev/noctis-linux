#!/usr/bin/env node
/**
 * NOCTIS Linux PID 1.
 *
 * The Linux kernel owns scheduling, memory, drivers, filesystems and TCP/IP.
 * Everything the operator sees here is JavaScript: this process is PID 1,
 * child processes are JS programs, worker_threads are real OS threads, and
 * the generators in demos/coroutines.js are user-space coroutines.
 */
import fs from 'node:fs';
import os from 'node:os';
import process from 'node:process';
import { OS_NAME, VERSION } from './version.js';
import { parseNoctisOptions } from './lib/cmdline.js';
import { runFsDemo } from './demos/fs.js';
import { runCoroutineDemo } from './demos/coroutines.js';
import { runThreadDemo } from './demos/threads.js';
import { runProcessDemo } from './demos/processes.js';
import { runNativeDemo } from './demos/native.js';
import { httpGet, interfaceSummary, writeResolverConfig, startHttpService } from './demos/network.js';

const failures = [];

function emit(line) {
  process.stdout.write(line + '\n');
}

function describeError(error) {
  return error && (error.stack || error.message) ? (error.stack || error.message) : String(error);
}

function readCmdline() {
  try { return fs.readFileSync('/proc/cmdline', 'utf8').trim(); } catch { return ''; }
}

let phaseCount = 0;

async function phase(name, fn) {
  phaseCount += 1;
  try {
    return await fn();
  } catch (error) {
    failures.push(name);
    emit('[fail] ' + name + ': ' + describeError(error));
    return null;
  }
}

async function main() {
  const options = parseNoctisOptions(readCmdline());
  emit('');
  emit('============================================================');
  emit('  ' + OS_NAME + ' ' + VERSION + ' - JavaScript userland on Linux');
  emit('============================================================');
  emit('[boot] kernel=' + os.release() + ' arch=' + os.arch() + ' hostname=' + os.hostname());
  emit('[boot] PID 1 is JS: pid=' + process.pid + ' uid=' + process.getuid() + ' node=' + process.version + ' cpus=' + os.cpus().length);

  await phase('fs', () => runFsDemo(emit));
  await phase('coroutine', () => runCoroutineDemo(emit));
  await phase('threads', () => runThreadDemo(emit));
  await phase('processes', () => runProcessDemo(emit));
  await phase('native', () => runNativeDemo(emit));

  await phase('network', async () => {
    writeResolverConfig();
    emit('[net] interfaces ' + interfaceSummary().text);

    const hostPort = Number.parseInt(options.hosthttp || '', 10);
    if (Number.isInteger(hostPort) && hostPort > 0) {
      const answer = await httpGet('http://10.0.2.2:' + hostPort + '/ping?from=noctis', 10000);
      emit('[net] host-http status=' + answer.status + ' body=' + answer.body.replace(/\s+/g, ' ').slice(0, 160));
    }

    try {
      const external = await httpGet('http://example.com/', 8000);
      emit('[net] internet-http example.com status=' + external.status + ' bytes=' + external.body.length);
    } catch (error) {
      emit('[net] internet-http unavailable: ' + (error && error.message ? error.message : String(error)));
    }

    await startHttpService(8080);
    emit('[net] js-http listening 0.0.0.0:8080');
  });

  const ok = failures.length === 0;
  emit('[init] phases=' + phaseCount + ' passed=' + (phaseCount - failures.length) + ' failures=' + JSON.stringify(failures));
  emit(ok ? '[[NOCTIS_READY]]' : '[[NOCTIS_DEGRADED]]');

  // PID 1 must not exit: the kernel treats an exiting init as a panic.
  setInterval(() => {}, 1 << 30);
}

main().catch((error) => {
  emit('[init] fatal: ' + describeError(error));
  emit('[[NOCTIS_DEGRADED]]');
  setInterval(() => {}, 1 << 30);
});
