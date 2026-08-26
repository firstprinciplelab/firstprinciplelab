'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createColors } from '../../index.js';

test('StyledText renders consistently to ANSI, plain, HTML, and tokens', async () => {
  const colors = createColors({ legacy: false, forcedLevel: 1, profile: 'safe' });
  try {
    const value = colors.text('Hello').style(['bold', 'red']).concat(' ').concat(colors.text('site').link('https://example.com'));
    const ansi = colors.render(value, { target: 'ansi', level: 1, hyperlinks: true });
    const plain = colors.render(value, { target: 'plain' });
    const html = colors.render(value, { target: 'html' });
    const tokens = colors.render(value, { target: 'tokens' });
    assert.equal(colors.strip(ansi), 'Hello site');
    assert.equal(plain, 'Hello site');
    assert.match(html, /<span/);
    assert.match(html, /<a href="https:\/\/example.com"/);
    assert.equal(Array.isArray(tokens), true);
    assert.equal(tokens[0].type, 'style');
  } finally {
    await colors.dispose();
  }
});


test('TrustedAnsi remains a trusted fragment node while plain conversion strips controls', async () => {
  const colors = createColors({ legacy: false, forcedLevel: 1, profile: 'safe' });
  try {
    const trusted = colors.trustedAnsi('\x1b[1mtrusted\x1b[22m');
    const value = colors.fragment('A', trusted, 'B');
    assert.equal(value.nodes[1].type, 'trusted');
    assert.equal(value.plain(), 'AtrustedB');
    assert.equal(colors.plain(value), 'AtrustedB');
    assert.equal(colors.render(value, { target: 'ansi', level: 1 }), 'A\x1b[1mtrusted\x1b[22mB');
  } finally {
    await colors.dispose();
  }
});
