'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createColors, SecurityRejectedError } from '../../index.js';

test('safe profile removes terminal escapes, controls, and bidi overrides', async () => {
  const colors = createColors({ profile: 'safe', legacy: false });
  try {
    const input = '\x1b[31mred\x1b[0m\x1b]8;;https://example.com\x07link\x1b]8;;\x07\u0007\u202E';
    const output = colors.sanitize(input);
    assert.equal(output, 'redlink');
    const report = colors.runtime.security.report(input);
    assert.equal(report.safe, false);
    assert.ok(report.removedCharacters > 0);
  } finally {
    await colors.dispose();
  }
});

test('safe hyperlinks allow configured schemes and reject dangerous schemes', async () => {
  const colors = createColors({ profile: 'safe', legacy: false, forcedLevel: 1 });
  try {
    assert.equal(colors.link('click', 'javascript:alert(1)', { when: 'always' }), 'click');
    assert.match(colors.link('click', 'https://example.com', { when: 'always' }), /^\x1b\]8;;https:\/\//);
  } finally {
    await colors.dispose();
  }
});

test('strict limits reject oversized terminal input deterministically', async () => {
  const colors = createColors({ profile: 'strict', legacy: false, security: { maxTextBytes: 8 } });
  try {
    assert.throws(() => colors.sanitize('123456789'), SecurityRejectedError);
  } finally {
    await colors.dispose();
  }
});

test('trusted ANSI is explicit and still strips in plain rendering', async () => {
  const colors = createColors({ profile: 'safe', legacy: false, forcedLevel: 1 });
  try {
    const trusted = colors.trustedAnsi('\x1b[1mtrusted\x1b[22m', { source: 'test' });
    assert.equal(String(trusted), '\x1b[1mtrusted\x1b[22m');
    assert.equal(colors.sanitize(trusted), String(trusted));
    assert.equal(colors.plain(colors.text('A').concat(colors.fragment(trusted))), 'Atrusted');
  } finally {
    await colors.dispose();
  }
});

test('safe URL policy rejects encoded and local dangerous schemes', async () => {
  const colors = createColors({ profile: 'safe', legacy: false, forcedLevel: 1 });
  try {
    for (const url of [
      'javascript:alert(1)',
      'java\tscript:alert(1)',
      'javascript%3Aalert(1)',
      'javascript%253Aalert(1)',
      'data:text/html,unsafe',
      'file:///etc/passwd',
      'blob:https://example.test/id',
    ]) {
      assert.equal(colors.runtime.security.sanitizeUrl(url), null, url);
      assert.equal(colors.strip(colors.link('safe label', url, { when: 'always' })), 'safe label');
    }
    assert.equal(colors.runtime.security.sanitizeUrl('https://example.test/path'), 'https://example.test/path');
    assert.equal(colors.runtime.security.sanitizeUrl('/relative/path'), '/relative/path');
  } finally {
    await colors.dispose();
  }
});
