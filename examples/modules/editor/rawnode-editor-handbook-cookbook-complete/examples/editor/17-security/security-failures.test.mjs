'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorSecurityPolicy } from 'rawnode/editor';

test('security policy fails closed for authentication, raw HTML, unsafe URLs, and prototype keys', () => {
  const policy = new EditorSecurityPolicy({ requireAuthentication: true, allowRawHtml: false, limits: { maxMetaBytes: 1024, maxMetaDepth: 8, maxMetaKeys: 100 } });
  assert.throws(() => policy.assertAuthenticated({}), (error) => error?.code === 'EDITOR_AUTHENTICATION_REQUIRED');
  assert.throws(() => policy.trustHtml('<b>x</b>'), (error) => error?.code === 'EDITOR_RAW_HTML_DISABLED');
  assert.equal(policy.sanitizeUrl('javascript:alert(1)'), '#');
  const sanitized = policy.sanitizeMeta(JSON.parse('{"safe":true,"__proto__":{"polluted":true}}'));
  assert.equal(sanitized.safe, true);
  assert.equal(Object.hasOwn(sanitized, '__proto__'), false);
});
