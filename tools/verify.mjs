#!/usr/bin/env node
/** Full local gate: unit tests, artifact hashes, kernel config, public scan, QEMU boot. */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runIso = process.argv.includes('--iso');
let failed = false;
function ok(message) { console.log('OK   ' + message); }
function bad(message) { console.error('FAIL ' + message); failed = true; }
function node(args, extra = {}) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', ...extra });
  return result.status === 0;
}

console.log('== unit tests ==');
const testFiles = ['tests/scheduler.test.mjs', 'tests/cmdline.test.mjs'];
if (node(['--test', '--test-isolation=none', ...testFiles])) ok('unit tests'); else bad('unit tests');

console.log('== artifacts ==');
const manifestPath = path.join(root, 'dist', 'manifest.json');
let manifest = null;
try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch (error) { bad('missing dist/manifest.json: ' + error.message); }
if (manifest) {
  for (const [name, info] of Object.entries(manifest.artifacts)) {
    const file = path.join(root, info.path);
    if (!fs.existsSync(file)) { bad('missing artifact ' + name); continue; }
    const bytes = fs.readFileSync(file);
    const sha = crypto.createHash('sha256').update(bytes).digest('hex');
    if (sha !== info.sha256 || bytes.length !== info.bytes) bad(name + ' hash/size mismatch');
    else ok(name + ' ' + info.bytes + ' bytes sha256=' + sha.slice(0, 16) + '...');
  }
}

console.log('== kernel config ==');
const config = fs.readFileSync(path.join(root, 'kernel', 'config'), 'utf8');
const requiredConfig = [
  'CONFIG_64BIT=y', 'CONFIG_SMP=y', 'CONFIG_BLK_DEV_INITRD=y', 'CONFIG_RD_GZIP=y',
  'CONFIG_VIRTIO_NET=y', 'CONFIG_E1000=y', 'CONFIG_IP_PNP=y', 'CONFIG_IP_PNP_DHCP=y',
  'CONFIG_DEVTMPFS=y', 'CONFIG_DEVTMPFS_MOUNT=y', 'CONFIG_BINFMT_SCRIPT=y',
  'CONFIG_SERIAL_8250_CONSOLE=y', 'CONFIG_FUTEX=y', 'CONFIG_EPOLL=y', 'CONFIG_EVENTFD=y',
  'CONFIG_SIGNALFD=y', 'CONFIG_TIMERFD=y', 'CONFIG_LOCALVERSION="-noctis"',
];
const missingConfig = requiredConfig.filter((line) => !config.split(/\r?\n/).includes(line));
if (missingConfig.length) bad('kernel config missing: ' + missingConfig.join(', ')); else ok('kernel config has ' + requiredConfig.length + ' required options');

console.log('== public scan ==');
if (node(['tools/check-public.mjs'])) ok('public scan'); else bad('public scan');

console.log('== QEMU: direct kernel + initrd ==');
if (node(['tools/qemu-test.mjs'])) ok('QEMU direct boot'); else bad('QEMU direct boot');
if (runIso) {
  console.log('== QEMU: GRUB ISO ==');
  if (node(['tools/qemu-test.mjs', '--iso'])) ok('QEMU ISO boot'); else bad('QEMU ISO boot');
}

if (failed) { console.error('VERIFY FAIL'); process.exit(1); }
console.log('VERIFY PASS' + (runIso ? ' (direct + ISO)' : ' (direct)'));
