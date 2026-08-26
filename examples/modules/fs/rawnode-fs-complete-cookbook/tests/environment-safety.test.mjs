import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const sensitive = /(?:SECRET|TOKEN|PASSWORD|PRIVATE_KEY|ACCESS_KEY|ACCOUNT_KEY|CREDENTIAL|SAS|SIGNATURE|ENCRYPTION_KEY)$/;

async function collect(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await collect(absolute, output);
    else if (entry.isFile() && entry.name.includes('.env')) output.push(absolute);
  }
  return output;
}

test('checked-in environment examples contain no literal secrets', async () => {
  const files = [...await collect('env'), ...await collect('examples/fs'), ...await collect('applications')];
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    for (const line of source.split(/\r?\n/)) {
      const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line.trim());
      if (!match || !sensitive.test(match[1])) continue;
      assert.equal(match[2].trim(), '', `${file} contains a literal value for ${match[1]}`);
    }
  }
});
