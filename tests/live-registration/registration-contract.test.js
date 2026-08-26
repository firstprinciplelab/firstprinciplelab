'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const viewUrl = new URL('../../resources/views/live/auth/register.rnv', import.meta.url);
const routeUrl = new URL('../../routes/web.js', import.meta.url);
const migrationUrl = new URL('../../database/migrations/20260801000100_create_live_registration_user_indexes.js', import.meta.url);

test('registration view exposes deferred binding, one submit owner, password controls, and server errors', async () => {
  const source = await readFile(viewUrl, 'utf8');
  assert.match(source, /<form\s+rn-submit="register"/);
  assert.match(source, /rn-model\.defer="form\.data\.email"/);
  assert.match(source, /rn-model\.defer="form\.data\.password"/);
  assert.match(source, /type="password"/);
  assert.match(source, /form\.errors\.email/);
  assert.match(source, /rn-loading\.attr="disabled"/);
  assert.equal((source.match(/rn-submit="register"/g) || []).length, 1);
});

test('registration route is a full Live and SDSPA page', async () => {
  const source = await readFile(routeUrl, 'utf8');
  assert.match(source, /Router\.live\("\/workshop\/register", Register/);
  assert.match(source, /name:\s*"workshop\.register"/);
  assert.match(source, /sdspa:\s*true/);
});

test('registration migration creates unique email and username indexes', async () => {
  const source = await readFile(migrationUrl, 'utf8');
  assert.match(source, /users_unique_email/);
  assert.match(source, /users_unique_username/);
  assert.match(source, /createdAt:\s*-1/);
  assert.match(source, /unique:\s*true/);
});
