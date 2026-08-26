'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createColors, updateSgrState, parseSgrParameters, sliceVisible,
  padEndVisible, padStartVisible, visibleLength, wrap, stripAnsi,
} from '../../index.js';

test('visible width is grapheme- and ANSI-aware', async () => {
  const colors = createColors({ legacy: false, forcedLevel: 1 });
  try {
    assert.equal(colors.visibleLength('🙂'), 2);
    assert.equal(colors.visibleLength('e\u0301'), 1);
    assert.equal(colors.visibleLength('界'), 2);
    assert.equal(colors.visibleLength('👨‍👩‍👧‍👦'), 2);
    assert.equal(colors.visibleLength(colors.red('hello')), 5);
  } finally {
    await colors.dispose();
  }
});

test('ANSI-preserving slices close active styles safely', async () => {
  const colors = createColors({ legacy: false, forcedLevel: 1 });
  try {
    const input = colors.red('hello');
    const sliced = colors.sliceAnsi(input, 1, 4);
    assert.equal(colors.strip(sliced), 'ell');
    assert.match(sliced, /\x1b\[0m$/);
  } finally {
    await colors.dispose();
  }
});

test('truncate and wrap never split common grapheme clusters', async () => {
  const colors = createColors({ legacy: false });
  try {
    assert.equal(colors.truncate('A🙂B', 3), 'A…');
    assert.equal(colors.wrap('one two three', 7), 'one two\nthree');
  } finally {
    await colors.dispose();
  }
});


test('SGR state keeps extended colors atomic when colors are replaced or closed', () => {
  assert.deepEqual(parseSgrParameters('38:2::255:0:1'), [38, 2, 255, 0, 1]);
  const state = { codes: [] };
  updateSgrState(state, [38, 2, 255, 0, 0]);
  updateSgrState(state, [48, 5, 17]);
  updateSgrState(state, [34]);
  assert.deepEqual(state.codes, [48, 5, 17, 34]);
  updateSgrState(state, [39]);
  assert.deepEqual(state.codes, [48, 5, 17]);

  const input = '\x1b[38;2;255;0;0mA\x1b[34mBC\x1b[0m';
  const sliced = sliceVisible(input, 1, 2);
  assert.equal(sliced, '\x1b[34mB\x1b[0m');
});

test('visible padding reaches the requested width with wide fill graphemes', () => {
  const right = padEndVisible('A', 4, '界');
  const left = padStartVisible('A', 4, '界');
  assert.equal(visibleLength(right), 4);
  assert.equal(visibleLength(left), 4);
  assert.equal(right, 'A界 ');
  assert.equal(left, '界 A');
});

test('ANSI-aware wrapping preserves active styles across word and newline boundaries', () => {
  const styled = '\x1b[31mhello world\nagain\x1b[39m';
  const lines = wrap(styled, 6);

  assert.deepEqual(lines.map(stripAnsi), ['hello', 'world', 'again']);
  assert.ok(lines.every((line) => !line.includes('\n')));
  assert.ok(lines.every((line) => line.includes('\x1b[31m')));
  assert.ok(lines.every((line) => line.endsWith('\x1b[0m') || line.endsWith('\x1b[39m')));
});

test('wrapping makes progress for wide graphemes narrower than the target column', () => {
  const lines = wrap('🙂🙂', 1);
  assert.deepEqual(lines, ['🙂', '🙂']);
  assert.deepEqual(lines.map((line) => visibleLength(line)), [2, 2]);
});
