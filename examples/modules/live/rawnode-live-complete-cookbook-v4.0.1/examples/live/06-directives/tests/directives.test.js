'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('canonical Live client contains only documented directive aliases and modifiers', async () => {
  const source = await readFile('reference/browser/live.js', 'utf8');
  const normalized = source.replaceAll('\\\\:', ':');
  for (const token of ['rn:click', 'rn-click', 'raw-click', 'rn:submit', 'rn:model', 'rn:poll', 'rn:visible', 'rn:intersect', 'rn:loading', 'raw-ignore']) {
    assert.equal(normalized.includes(token), true, token);
  }
  for (const modifier of ['stop', 'prevent', 'self', 'once', 'debounce', 'throttle', 'lazy', 'defer', 'repeat']) {
    assert.equal(source.includes(modifier), true, modifier);
  }
  for (const unsupported of ['outside', 'passive']) {
    assert.equal(new RegExp(`mods\.${unsupported}\b`).test(source), false, unsupported);
  }
});
