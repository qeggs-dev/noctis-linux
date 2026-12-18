#!/usr/bin/env node
/**
 * Boot dist/bzImage + dist/initramfs.cpio.gz in QEMU and assert the JS userland.
 *
 * On Windows the DSH workspace-write sandbox forbids Node from spawning a
 * child whose stdio uses pipes (spawn EPERM). We therefore point QEMU's
 * stdio at a log file and read that file, which avoids pipes entirely.
 */
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(repoRoot, 'dist');
const kernelPath = path.join(distDir, 'bzImage');
const initrdPath = process.env.NOCTIS_INITRD || path.join(distDir, 'initramfs.cpio.gz');
const logPath = path.join(distDir, 'qemu-serial.log');
const BOOT_TIMEOUT_MS = Number(process.env.NOCTIS_BOOT_TIMEOUT_MS || 240000);
const useIso = process.argv.includes('--iso');
const isoPath = path.join(distDir, 'noctis-linux-0.1.0.iso');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findQemu() {
  const candidates = [
    process.env.QEMU,
    'qemu-system-x86_64',
    'qemu-system-x86_64.exe',
    '/usr/bin/qemu-system-x86_64',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate.includes('/') || candidate.includes('\\')) {
      if (fs.existsSync(candidate)) return candidate;
    } else {
      const probe = spawnSync(candidate, ['--version'], { stdio: 'ignore' });
      if (probe.status === 0) return candidate;
    }
  }
  throw new Error('qemu-system-x86_64 not found; set QEMU to its path');
}

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function readLog() {
  try { return fs.readFileSync(logPath, 'utf8'); } catch { return ''; }
}

async function main() {
  if (!fs.existsSync(kernelPath)) throw new Error('missing dist/bzImage');
  if (!useIso && !fs.existsSync(initrdPath)) throw new Error('missing dist/initramfs.cpio.gz');
  if (useIso && !fs.existsSync(isoPath)) throw new Error('missing dist/noctis-linux-0.1.0.iso');

  let hostHits = 0;
  const hostServer = http.createServer((request, response) => {
    hostHits += 1;
    const body = JSON.stringify({ from: 'host', path: request.url, hits: hostHits });
    response.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) });
    response.end(body);
  });
  await new Promise((resolve) => hostServer.listen(0, '127.0.0.1', resolve));
  const hostPort = hostServer.address().port;
  const qemuPort = await freePort();
  console.log('probe servers ready: hostPort=' + hostPort + ' qemuPort=' + qemuPort);

  const qemu = findQemu();
  const args = ['-machine', 'pc', '-cpu', 'max', '-m', '1024', '-smp', '2'];
  if (useIso) {
    args.push('-cdrom', isoPath, '-boot', 'd');
  } else {
    args.push('-kernel', kernelPath, '-initrd', initrdPath,
      '-append', 'console=ttyS0 rdinit=/init panic=-1 loglevel=4 ip=dhcp noctis.hosthttp=' + hostPort);
  }
  args.push(
    '-netdev', 'user,id=n0,hostfwd=tcp:127.0.0.1:' + qemuPort + '-:8080',
    '-device', 'virtio-net-pci,netdev=n0',
    '-display', 'none',
    '-serial', 'stdio',
    '-monitor', 'none',
    '-no-reboot',
  );
  console.log('qemu=' + qemu + ' hostfwd=' + qemuPort + '->8080');

  let logFd = null;
  let qemuProcess = null;
  let exited = false;
  let spawnError = null;
  let failure = null;
  let httpBody = null;

  async function waitForText(needle, timeoutMs) {
    const started = Date.now();
    for (;;) {
      if (readLog().includes(needle)) return;
      if (spawnError) throw new Error('could not spawn QEMU: ' + spawnError.message);
      if (exited) throw new Error('QEMU exited before marker ' + JSON.stringify(needle));
      if (Date.now() - started > timeoutMs) throw new Error('timed out waiting for ' + JSON.stringify(needle));
      await sleep(100);
    }
  }

  try {
    logFd = fs.openSync(logPath, 'w');
    qemuProcess = spawn(qemu, args, { cwd: repoRoot, stdio: ['ignore', logFd, logFd], windowsHide: true });
    qemuProcess.once('error', (error) => { spawnError = error; });
    qemuProcess.once('exit', (code, signal) => {
      exited = true;
      console.log('qemu exit code=' + code + ' signal=' + signal);
    });

    await waitForText('[[NOCTIS_READY]]', BOOT_TIMEOUT_MS);
    const response = await fetch('http://127.0.0.1:' + qemuPort + '/whoami', { signal: AbortSignal.timeout(8000) });
    httpBody = await response.json();
    if (response.status !== 200) throw new Error('in-guest HTTP status ' + response.status);
    if (httpBody.pid !== 1) throw new Error('in-guest HTTP pid ' + httpBody.pid + ' is not 1');
    if (httpBody.os !== 'NOCTIS Linux') throw new Error('unexpected os field ' + httpBody.os);

    const output = readLog();
    if (httpBody.kernel !== output.match(/kernel=(\S+)/)?.[1]) {
      throw new Error('kernel mismatch: ' + httpBody.kernel);
    }
    const required = [
      'PID 1 is JS: pid=1',
      '[fs] write/read/unlink ok',
      '[coro] round-robin order=A1 B1 C1 A2 B2 C2 A3 B3 C3',
      '[thread] shared counter=2',
      '[proc] exits alpha=11 beta=22',
      '[net] js-http listening 0.0.0.0:8080',
      '[[NOCTIS_READY]]',
    ];
    for (const needle of required) {
      if (!output.includes(needle)) throw new Error('missing expected serial output: ' + needle);
    }
    if (output.includes('[fail]')) throw new Error('guest reported a failed phase');
    if (!useIso && hostHits < 1) throw new Error('host HTTP probe was never reached');

    const external = output.match(/\[net\] internet-http example\.com status=(\d+)/);
    console.log('PASS: boot -> JS PID 1 -> process / thread / coroutine / fs / network');
    console.log('  in-guest HTTP /whoami => ' + JSON.stringify(httpBody));
    console.log('  host HTTP probe hits=' + hostHits);
    console.log('  external HTTP: ' + (external ? external[1] : 'unavailable (not required)'));
  } catch (error) {
    failure = error;
    console.error('FAIL: ' + (error && error.stack || error));
    console.error('--- serial tail ---');
    console.error(readLog().slice(-5000));
  } finally {
    if (qemuProcess && !exited && !spawnError) {
      qemuProcess.kill();
      await Promise.race([once(qemuProcess, 'exit'), sleep(3000)]);
      if (!exited) {
        spawnSync('taskkill', ['/pid', String(qemuProcess.pid), '/T', '/F'], { stdio: 'ignore' });
        await Promise.race([once(qemuProcess, 'exit'), sleep(3000)]);
      }
    }
    if (logFd !== null) { try { fs.closeSync(logFd); } catch {} }
    hostServer.closeAllConnections?.();
    hostServer.close();
    console.log('serial log: ' + logPath + ' (' + readLog().length + ' chars)');
  }
  process.exitCode = failure ? 1 : 0;
  process.exit(process.exitCode);
}

main().catch((error) => { console.error(error && error.stack || error); process.exit(1); });
