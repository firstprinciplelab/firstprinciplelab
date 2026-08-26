'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml, normalizePathname, safeJson, safeUrl, redact, secureEqualText } from '../../app/Services/Docs/DocsSecurity.js';

test('documentation output helpers escape markup and script-closing input', () => {
  assert.equal(escapeHtml('<script>'), '&lt;script&gt;');
  assert.doesNotMatch(safeJson({ value: '</script><script>' }), /<\/script>/i);
});

test('documentation paths and URLs fail closed', () => {
  assert.equal(normalizePathname('/docs//1.x/live'), '/docs/1.x/live');
  assert.throws(() => normalizePathname('/docs/../secret'));
  assert.equal(safeUrl('javascript:alert(1)'), '#');
  assert.equal(safeUrl('/docs/1.x/live'), '/docs/1.x/live');
});

test('diagnostic redaction removes secret-like values', () => {
  const value = redact({ token: 'secret', nested: { password_hash: 'hash', safe: 'yes' } });
  assert.equal(value.token, '[redacted]');
  assert.equal(value.nested.password_hash, '[redacted]');
  assert.equal(value.nested.safe, 'yes');
  assert.equal(secureEqualText('same', 'same'), true);
});
