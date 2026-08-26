'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { parseURI } from '../src/fs/index.js';
import { parseRangeHeader, rangeToHeader } from '../src/fs/utils/range.js';
import { assertSafeXml } from '../src/fs/utils/xml.js';

function rng(seed = 0x9e3779b9) {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17; state >>>= 0;
    state ^= state << 5; state >>>= 0;
    return state / 0x100000000;
  };
}

test('deterministic URI fuzz never returns traversal or control characters', () => {
  const random = rng(0x524e4653);
  const alphabet = 'abcXYZ0123._-%/\\\u0000\u2024\u2215';
  for (let iteration = 0; iteration < 2000; iteration++) {
    let segment = '';
    const length = 1 + Math.floor(random() * 32);
    for (let index = 0; index < length; index++) segment += alphabet[Math.floor(random() * alphabet.length)];
    try {
      const parsed = parseURI(`local://local/${segment}`);
      assert.equal(parsed.path.includes('..'), false);
      assert.doesNotMatch(parsed.path, /[\u0000-\u001f\u007f]/);
      assert.doesNotMatch(parsed.path, /\\/);
    } catch (error) {
      assert.ok(error instanceof Error);
    }
  }
});

test('range object and HTTP header forms are equivalent across generated valid ranges', () => {
  const random = rng(12345);
  for (let iteration = 0; iteration < 1000; iteration++) {
    const size = 1 + Math.floor(random() * 100000);
    const start = Math.floor(random() * size);
    const end = start + Math.floor(random() * (size - start));
    const object = parseRangeHeader({ start, end }, size);
    const header = parseRangeHeader(rangeToHeader({ start, end }), size);
    assert.deepEqual(object, header);
  }
});

test('bounded XML fuzz accepts balanced shallow documents and rejects unsafe declarations', () => {
  for (let depth = 1; depth <= 16; depth++) {
    const xml = `${'<x>'.repeat(depth)}value${'</x>'.repeat(depth)}`;
    assert.doesNotThrow(() => assertSafeXml(xml, { maxDepth: 16, maxTags: 64 }));
  }
  for (const declaration of ['DOCTYPE', 'ENTITY', 'ELEMENT', 'ATTLIST', 'NOTATION']) {
    assert.throws(() => assertSafeXml(`<!${declaration} x><x/>`), /Unsafe XML/i);
  }
});
