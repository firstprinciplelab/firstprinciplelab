'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(new URL('../..', import.meta.url).pathname);

function run(relative, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [relative], {
      cwd: root,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

test('representative BSON, driver, ORM, enterprise, schema, and Studio examples execute', async () => {
  const examples = [2, 8, 14, 20, 31, 43, 58, 67, 71, 74, 77, 84, 90, 93, 97];
  for (const number of examples) {
    const prefix = String(number).padStart(3, '0');
    const { readdir } = await import('node:fs/promises');
    const directory = (await readdir(path.join(root, 'examples'))).find((entry) => entry.startsWith(`${prefix}-`));
    assert.ok(directory, `missing example ${number}`);
    const result = await run(`examples/${directory}/index.js`, {
      RAWMONGO_INTEGRATION_URI: '', MONGO_URI: '',
    });
    assert.equal(result.code, 0, `${directory}\n${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout, /"example"/);
  }
});
