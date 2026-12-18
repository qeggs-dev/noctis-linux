#!/usr/bin/env node
/** Scan text files for local paths / hostnames / private addresses before publishing. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skipDirs = new Set(['.git', 'build', 'node_modules', '.tmp']);
const skipExt = new Set(['.gz', '.iso', '.png', '.jpg', '.node', '.bin', '.vmdk', '.vmem', '.nvram']);
const patterns = [
  { label: 'Windows local path', re: /[A-Za-z]:[\\/](?:Users|Projects|Apps|Deepseek)/i },
  { label: 'local user name', re: new RegExp('Administrator' + '-Local', 'i') },
  { label: 'local hostname', re: /DESKTOP-[A-Z0-9]+/i },
  { label: 'private lab address', re: /192\.168\.0\.(?:172|252)|172\.30\.251\.70/ },
  { label: 'session id', re: /session-[a-z0-9]{12,}/i },
  { label: 'API key', re: /sk-[A-Za-z0-9]{20,}/ },
];

let files = 0;
let violations = 0;
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!skipDirs.has(entry.name)) walk(full); continue; }
    if (!entry.isFile()) continue;
    if (skipExt.has(path.extname(entry.name).toLowerCase())) continue;
    const stat = fs.statSync(full);
    if (stat.size > 2 * 1024 * 1024) continue;
    let text;
    try { text = fs.readFileSync(full, 'utf8'); } catch { continue; }
    if (text.includes('\u0000')) continue;
    files += 1;
    const lines = text.split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      for (const pattern of patterns) {
        if (pattern.re.test(lines[index])) {
          console.log('PUBLIC SCAN HIT ' + path.relative(root, full) + ':' + (index + 1) + ' [' + pattern.label + '] ' + lines[index].trim().slice(0, 160));
          violations += 1;
        }
      }
    }
  }
}
walk(root);
console.log('public scan: ' + files + ' files checked, ' + violations + ' violations');
process.exitCode = violations === 0 ? 0 : 1;
