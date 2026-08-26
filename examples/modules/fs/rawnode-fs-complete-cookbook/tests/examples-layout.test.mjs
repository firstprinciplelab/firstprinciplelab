import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, access } from 'node:fs/promises';
import path from 'node:path';

const requiredHeadings = ['### Purpose','### Level','### Runtime','### Prerequisites','### Directory structure','### Complete source','### Run commands','### Expected result','### Execution path','### Failure behavior','### Cleanup','### Production notes','### Test','### Validation status'];

test('example ladder contains 61 numbered complete examples and two applications', async () => {
  const root = path.resolve('examples/fs');
  const directories = (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory() && entry.name !== '_shared').map((entry) => entry.name).sort();
  assert.equal(directories.length, 27);
  const numbered = [];
  for (const directory of directories) {
    const absolute = path.join(root, directory);
    const names = await readdir(absolute);
    for (const name of names) if (/^example-\d{2}-.*\.mjs$/.test(name)) numbered.push(name);
    const readme = await readFile(path.join(absolute, 'README.md'), 'utf8');
    for (const heading of requiredHeadings) assert.ok(readme.includes(heading), `${directory} missing ${heading}`);
    await access(path.join(absolute, 'index.test.mjs'));
  }
  assert.equal(numbered.length, 61);
  const numbers = numbered.map((name) => Number(/^example-(\d{2})-/.exec(name)[1])).sort((a, b) => a - b);
  assert.deepEqual(numbers, Array.from({ length: 61 }, (_, index) => index + 1));
  assert.ok(directories.includes('public-media-library'));
  assert.ok(directories.includes('enterprise-storage-vault'));
});
