import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import { OS_NAME, VERSION } from '../version.js';

export function httpGet(url, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const request = http.get(url, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body }));
    });
    request.setTimeout(timeoutMs, () => request.destroy(new Error('timeout after ' + timeoutMs + 'ms')));
    request.on('error', reject);
  });
}

export function interfaceSummary() {
  const interfaces = os.networkInterfaces();
  const parts = [];
  for (const [name, addresses] of Object.entries(interfaces)) {
    for (const address of addresses || []) {
      if (address.family === 'IPv4') parts.push(name + '=' + address.address + '/' + address.netmask);
    }
  }
  return { interfaces, text: parts.join(' ') || 'none' };
}

export function writeResolverConfig() {
  const servers = [];
  const interfaces = os.networkInterfaces();
  const onSlirp = Object.values(interfaces).some((list) => (list || []).some((address) => address.family === 'IPv4' && address.address.startsWith('10.0.2.')));
  if (onSlirp) servers.push('10.0.2.3');
  try {
    const rows = fs.readFileSync('/proc/net/route', 'utf8').trim().split('\n').slice(1);
    for (const row of rows) {
      const columns = row.trim().split(/\s+/);
      if (columns[1] === '00000000' && columns[2] && columns[2] !== '00000000') {
        const hex = columns[2];
        const gateway = [0, 2, 4, 6].map((i) => parseInt(hex.slice(i, i + 2), 16)).reverse().join('.');
        if (!servers.includes(gateway)) servers.push(gateway);
      }
    }
  } catch {}
  // QEMU's slirp DNS forwarder is always 10.0.2.3; VMware NAT offers DNS at the gateway.
  if (!servers.includes('10.0.2.3')) servers.push('10.0.2.3');
  fs.writeFileSync('/etc/resolv.conf', servers.map((server) => 'nameserver ' + server).join('\n') + '\noptions timeout:1 attempts:2\n');
  try { fs.writeFileSync('/etc/nsswitch.conf', 'hosts: files dns\n'); } catch {}
  try { fs.writeFileSync('/etc/hosts', '127.0.0.1 localhost\n'); } catch {}
}

export function startHttpService(port = 8080) {
  const server = http.createServer((request, response) => {
    const payload = JSON.stringify({
      os: OS_NAME,
      version: VERSION,
      pid: process.pid,
      hostname: os.hostname(),
      kernel: os.release(),
      method: request.method,
      url: request.url,
    });
    response.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'content-length': Buffer.byteLength(payload),
    });
    response.end(payload);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => resolve(server));
  });
}
