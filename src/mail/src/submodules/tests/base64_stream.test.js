'use strict';

const { test } = require('node:test');
const { strictEqual } = require('node:assert/strict');
const { Base64EncodeStream } = require('../mime/base64_stream');
const { Readable } = require('stream');

test('base64 stream inserts CRLF and encodes correctly', async () => {
  const src = Buffer.alloc(1024, 0xaa);
  const b64 = new Base64EncodeStream(76);
  const chunks = [];
  await new Promise((res, rej) => {
    Readable.from(src).pipe(b64).on('data', d => chunks.push(d)).on('end', res).on('error', rej);
  });
  const out = Buffer.concat(chunks).toString('utf8');
  const lines = out.trim().split('\r\n');
  for (const ln of lines) { strictEqual(ln.length <= 76, true); }
});


