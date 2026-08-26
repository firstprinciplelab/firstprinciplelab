
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(new URL('../..', import.meta.url).pathname);

test('environment-only default config boots with the log provider and no credentials', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', "import config from './config.mjs'; import Phone from './index.mjs'; const phone = new Phone(config); console.log(JSON.stringify(phone.manager.registry.names())); await phone.close();"], { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH, NODE_ENV: 'production', PHONE_VERIFICATION_SECRET: 'test-secret' } });
  assert.equal(result.status, 0, result.stderr); assert.deepEqual(JSON.parse(result.stdout.trim().split(/\n/).at(-1)), ['log']);
});
