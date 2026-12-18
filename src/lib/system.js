import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import process from 'node:process';
import { OS_NAME, VERSION } from '../version.js';

const require = createRequire(import.meta.url);

export const NATIVE_ADDON_PATH = process.env.NOCTIS_NATIVE_ADDON || '/usr/lib/noctis/native/noctis_native.node';

/** Load the dynamically linked N-API addon that exposes libc/syscalls to JS. */
export function loadNativeAddon(path = NATIVE_ADDON_PATH) {
  return require(path);
}

/**
 * The NOCTIS system API handed to JavaScript programs and apps.
 * High-level capabilities use Linux through Node's built-in modules;
 * the low-level calls go through our N-API addon (dlopen).
 */
export function createSystemApi() {
  const native = loadNativeAddon();
  return Object.freeze({
    version: VERSION,
    native: Object.freeze({
      getpid: () => native.getpid(),
      getppid: () => native.getppid(),
      getuid: () => native.getuid(),
      gettid: () => native.gettid(),
      uname: () => native.uname(),
    }),
    info() {
      return {
        name: OS_NAME,
        version: VERSION,
        pid: process.pid,
        ppid: process.ppid,
        uid: process.getuid(),
        kernel: os.release(),
        arch: os.arch(),
        hostname: os.hostname(),
        cpus: os.cpus().length,
        node: process.version,
      };
    },
    readFile(file) { return fs.readFileSync(file); },
    writeFile(file, data) { fs.writeFileSync(file, data); },
    readdir(dir) { return fs.readdirSync(dir); },
    interfaces() { return os.networkInterfaces(); },
    spawn(file, args = [], options = {}) {
      return new Promise((resolve, reject) => {
        const child = spawn(file, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
        let stdout = '';
        let stderr = '';
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', (chunk) => { stdout += chunk; });
        child.stderr.on('data', (chunk) => { stderr += chunk; });
        child.once('error', reject);
        child.once('close', (code, signal) => resolve({ code, signal, stdout, stderr }));
      });
    },
  });
}
