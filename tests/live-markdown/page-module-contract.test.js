'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Live page adapter owns non-SDSPA page modules and defers to SDSPA when enabled', async () => {
  const source = await readFile(new URL('../../resources/assets/js/rawnode-live-page.js', import.meta.url), 'utf8');
  assert.match(source, /config\.sdspa\?\.enabled === true/);
  assert.match(source, /await import\(specifier\)/);
  assert.match(source, /raw:after-update/);
  assert.match(source, /unmountPageModules/);
  assert.doesNotMatch(source, /eval\s*\(/);
  assert.doesNotMatch(source, /new Function\s*\(/);
});
