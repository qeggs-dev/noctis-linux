/**
 * Pull the noctis.* options out of the Linux kernel command line.
 * Unknown kernel parameters are ignored. Flags without '=' become '1'.
 */
export function parseNoctisOptions(cmdline) {
  const options = {};
  for (const token of String(cmdline || '').trim().split(/\s+/)) {
    if (!token.startsWith('noctis.')) continue;
    const body = token.slice('noctis.'.length);
    const eq = body.indexOf('=');
    if (eq === -1) options[body] = '1';
    else options[body.slice(0, eq)] = body.slice(eq + 1);
  }
  return options;
}
