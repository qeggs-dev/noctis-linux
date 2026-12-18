import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNoctisOptions } from '../src/lib/cmdline.js';

test('only noctis.* options are extracted from the kernel command line', () => {
  const options = parseNoctisOptions('console=ttyS0 rdinit=/init ip=dhcp noctis.hosthttp=1234 noctis.flag');
  assert.deepEqual(options, { hosthttp: '1234', flag: '1' });
});

test('missing or empty command line gives no options', () => {
  assert.deepEqual(parseNoctisOptions(''), {});
  assert.deepEqual(parseNoctisOptions(undefined), {});
});
