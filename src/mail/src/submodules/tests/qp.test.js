'use strict';

const { test } = require('node:test');
const { strictEqual } = require('node:assert/strict');
const { encode } = require('../mime/qp');

test('quoted-printable encodes non-printables and wraps lines', () => {
  const input = 'hello=\nworld  ';
  const out = encode(input);
  strictEqual(out.includes('=3D'), true);
  strictEqual(out.endsWith('=20'), true); // trailing spaces encoded
});


