const label = process.argv[2] || '';
if (label === 'alpha') {
  let total = 0;
  for (let i = 1; i <= 10; i += 1) total += i;
  console.log('[proc] alpha pid=' + process.pid + ' ppid=' + process.ppid + ' sum=' + total);
  process.exit(11);
} else if (label === 'beta') {
  console.log('[proc] beta pid=' + process.pid + ' ppid=' + process.ppid + ' timer=armed');
  setTimeout(() => {
    console.log('[proc] beta timer fired');
    process.exit(22);
  }, 25);
} else {
  console.error('[proc] unknown child label: ' + label);
  process.exit(2);
}
