import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export async function runProcessDemo(emit) {
  const childPath = fileURLToPath(new URL('../children/child.js', import.meta.url));
  emit('[proc] PID 1 is JavaScript: pid=' + process.pid + ' ppid=' + process.ppid);
  const one = (label) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [childPath, label], { stdio: ['ignore', 'inherit', 'inherit'] });
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ label, code, signal }));
  });
  const results = await Promise.all([one('alpha'), one('beta')]);
  emit('[proc] exits ' + results.map((r) => r.label + '=' + r.code).join(' '));
  return results;
}
