#!/usr/bin/env node
/**
 * Pack build/rootfs (+ the repo's src/ overlay at /etc/noctis) into a newc
 * cpio archive and gzip it for the Linux kernel's -initrd option.
 *
 * Runs on any OS with Node.js; no cpio binary is needed.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Map();
for (const arg of process.argv.slice(2)) {
  const eq = arg.indexOf('=');
  if (eq === -1) args.set(arg, '1');
  else args.set(arg.slice(0, eq), arg.slice(eq + 1));
}
const rootDir = path.resolve(args.get('--root') || path.join(repoRoot, 'build', 'rootfs'));
const srcDir = path.resolve(args.get('--src') || path.join(repoRoot, 'src'));
const outFile = path.resolve(args.get('--out') || path.join(repoRoot, 'dist', 'initramfs.cpio.gz'));

const S_IFDIR = 0o040000;
const S_IFREG = 0o100000;
const S_IFCHR = 0o020000;

// Windows staging loses POSIX permissions, so prescribe them explicitly.
const EXECUTABLES = new Set(['init', 'usr/bin/node', 'usr/bin/native-hello', 'lib64/ld-linux-x86-64.so.2']);

function walk(dir, prefix, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const full = path.join(dir, entry.name);
    const rel = prefix ? prefix + '/' + entry.name : entry.name;
    const stat = fs.lstatSync(full);
    if (stat.isDirectory()) {
      const mode = rel === 'tmp' ? 0o1777 : 0o755;
      out.push({ name: rel, mode: S_IFDIR | mode, data: Buffer.alloc(0), nlink: 2 });
      walk(full, rel, out);
    } else if (stat.isSymbolicLink()) {
      out.push({ name: rel, mode: 0o120777, data: Buffer.from(fs.readlinkSync(full), 'utf8'), nlink: 1 });
    } else if (stat.isFile()) {
      const perm = EXECUTABLES.has(rel) ? 0o755 : 0o644;
      out.push({ name: rel, mode: S_IFREG | perm, data: fs.readFileSync(full), nlink: 1 });
    } else {
      console.warn('skip special file', rel);
    }
  }
  return out;
}

const entries = walk(rootDir, '', []);
const seen = new Set(entries.map((entry) => entry.name));
function addEntry(entry) {
  if (seen.has(entry.name)) return;
  seen.add(entry.name);
  entries.push(entry);
}

// Overlay the JavaScript userland source at /etc/noctis.
addEntry({ name: 'etc', mode: S_IFDIR | 0o755, data: Buffer.alloc(0), nlink: 2 });
addEntry({ name: 'etc/noctis', mode: S_IFDIR | 0o755, data: Buffer.alloc(0), nlink: 2 });
for (const entry of walk(srcDir, 'etc/noctis', [])) addEntry(entry);

// The kernel needs /dev/console early; devtmpfs will mount over these later.
for (const [name, major, minor, perm] of [
  ['dev/console', 5, 1, 0o600],
  ['dev/null', 1, 3, 0o666],
  ['dev/tty', 5, 0, 0o666],
  ['dev/zero', 1, 5, 0o666],
  ['dev/urandom', 1, 9, 0o666],
]) {
  addEntry({ name, mode: S_IFCHR | perm, data: Buffer.alloc(0), nlink: 1, rdevmajor: major, rdevminor: minor });
}

entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

const chunks = [];
function header(fields) {
  return Buffer.from('070701' + fields.map((value) => (value >>> 0).toString(16).padStart(8, '0')).join(''), 'ascii');
}
let ino = 1;
for (const entry of entries) {
  const nameBytes = Buffer.from(entry.name + '\0', 'utf8');
  chunks.push(header([
    ino++, entry.mode, 0, 0, entry.nlink || 1, 0, entry.data.length,
    0, 0, entry.rdevmajor || 0, entry.rdevminor || 0, nameBytes.length, 0,
  ]));
  chunks.push(nameBytes);
  // newc aligns the file data to 4 bytes from the start of the 110-byte header.
  const namePad = (4 - ((110 + nameBytes.length) % 4)) % 4;
  if (namePad) chunks.push(Buffer.alloc(namePad));
  if (entry.data.length) {
    chunks.push(entry.data);
    const dataPad = (4 - (entry.data.length % 4)) % 4;
    if (dataPad) chunks.push(Buffer.alloc(dataPad));
  }
}
const trailerName = Buffer.from('TRAILER!!!\0', 'utf8');
chunks.push(header([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, trailerName.length, 0]));
chunks.push(trailerName);
const pad = (4 - ((110 + trailerName.length) % 4)) % 4;
if (pad) chunks.push(Buffer.alloc(pad));

const cpio = Buffer.concat(chunks);
const gz = zlib.gzipSync(cpio, { level: 6 });
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, gz);
console.log('initramfs: ' + entries.length + ' entries, ' + cpio.length + ' bytes cpio, ' + gz.length + ' bytes gz -> ' + outFile);
