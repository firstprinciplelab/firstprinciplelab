import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Studio and Client Portal routes are imported before the public fallback', async () => {
  const web = await readFile(new URL('../../routes/web.js', import.meta.url), 'utf8');
  const studio = await readFile(new URL('../../routes/studio.js', import.meta.url), 'utf8');
  assert.match(web, /import '\.\/studio\.js';/);
  assert.match(studio, /prefix: '\/workspace\/studio'/);
  assert.match(studio, /prefix: '\/portal'/);
  assert.match(studio, /clientIsolated: true/);
  assert.match(studio, /meta\(\{ csrf: true \}\)/);
});
