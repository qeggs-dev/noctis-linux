import fs from 'node:fs';

export function runFsDemo(emit) {
  const file = '/tmp/noctis-probe.txt';
  const text = 'hello from JS pid 1';
  fs.writeFileSync(file, text + '\n');
  const readBack = fs.readFileSync(file, 'utf8').trim();
  const size = fs.statSync(file).size;
  fs.unlinkSync(file);
  emit('[fs] write/read/unlink ok: "' + readBack + '" (' + size + ' bytes)');
  return { file, text: readBack, size };
}
