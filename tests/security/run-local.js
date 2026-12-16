const { spawnSync } = require('child_process');
const net = require('net');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const tests = [
  { name: 'doku-lib', file: 'test-doku-lib.js' },
  { name: 'doku-price', file: 'test-doku-price.js' },
  { name: 'doku-notify', file: 'test-doku-notify.js' },
  { name: 'doku-checkout', file: 'test-doku-checkout.js' },
  { name: 'doku-checkout-snapshot', file: 'test-doku-checkout-snapshot.js' },
  { name: 'apply-paid-status', file: 'test-apply-paid.js' },
  { name: 'doku-reconcile', file: 'test-doku-reconcile.js' },
  { name: 'firestore-rules', file: 'test-firestore-rules.js', needsEmulator: true }
];

function isPortOpen(port, host = '127.0.0.1', timeout = 1000) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    const finish = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeout);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

(async () => {
  const hasEmulator = (await isPortOpen(8080)) && (await isPortOpen(9099));
  const results = [];

  for (const test of tests) {
    if (test.needsEmulator && !hasEmulator) {
      console.log(`SKIP | ${test.name} | Firestore/Auth emulator not running on 127.0.0.1:8080/9099`);
      results.push({ ...test, status: 'skipped' });
      continue;
    }

    console.log(`\n=== ${test.name} ===`);
    const run = spawnSync(process.execPath, [path.join(__dirname, test.file)], {
      cwd: ROOT,
      stdio: 'inherit',
      env: process.env
    });

    if (run.error) {
      console.error(run.error);
      results.push({ ...test, status: 'failed' });
      continue;
    }
    results.push({ ...test, status: run.status === 0 ? 'passed' : 'failed' });
  }

  const failed = results.filter((r) => r.status === 'failed');
  const passed = results.filter((r) => r.status === 'passed');
  const skipped = results.filter((r) => r.status === 'skipped');

  console.log('\n=== summary ===');
  for (const r of results) console.log(`${r.status.toUpperCase().padEnd(7)} ${r.name}`);
  console.log(`\n${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped`);

  process.exit(failed.length ? 1 : 0);
})();
