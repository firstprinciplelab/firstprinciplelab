import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Client Portal action forms carry CSRF, expected version, and idempotency authority', async () => {
  const source = await readFile(new URL('../../resources/views/portal/engagements/show.rnv', import.meta.url), 'utf8');
  assert.match(source, /name="_token"/);
  assert.match(source, /name="expectedVersion"/);
  assert.match(source, /name="idempotencyKey"/);
  assert.match(source, /projection\.history/);
});
