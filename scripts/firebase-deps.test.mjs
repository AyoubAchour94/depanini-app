import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const lockfile = fs.readFileSync(new URL('../pnpm-lock.yaml', import.meta.url), 'utf8');

// Two copies break web sign-in with "No Firebase App '[DEFAULT]'" (#130). `firebase` and
// `@react-native-firebase/app`, which pins its own `firebase`, must be bumped together.
test('the lockfile has one version of @firebase/app', () => {
  const versions = [...lockfile.matchAll(/^ {2}'@firebase\/app@([^'(]+)/gm)].map((m) => m[1]);
  assert.equal(new Set(versions).size, 1, `found ${[...new Set(versions)].join(', ') || 'none'}`);
});
