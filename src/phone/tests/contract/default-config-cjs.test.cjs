'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');

test('CommonJS environment configuration keeps the local log provider available in production diagnostics', () => {
  const result = spawnSync(process.execPath, ['-e', "const config=require('./config/phone.cjs');const Phone=require('./index.cjs');const phone=new Phone(config);console.log(JSON.stringify(phone.manager.providerNames()));phone.close();"], {
    cwd: root,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, NODE_ENV: 'production', PHONE_VERIFICATION_SECRET: 'cjs-default-config-secret' },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout.trim().split(/\n/).at(-1)), ['log']);
});
