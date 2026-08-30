'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const routes = await readFile(new URL('../../routes/web.js', import.meta.url), 'utf8');

test('notification operations routes are registered before the public fallback', () => {
  for (const name of [
    'workspace.notifications.operations',
    'workspace.notifications.operations.health',
    'workspace.notifications.operations.retention',
    'workspace.notifications.dead-letters',
    'workspace.notifications.dead-letter',
    'workspace.notifications.dead-letter.replay',
  ]) assert.match(routes, new RegExp(`name\\('${name.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}'\\)`));

  const operations = routes.indexOf("workspace.notifications.operations");
  const fallback = routes.indexOf("public.not-found");
  assert.ok(operations >= 0 && fallback > operations);
});
