'use strict';

const { test } = require('node:test');
const { ok } = require('node:assert/strict');
const crypto = require('crypto');
const { promisify } = require('node:util');
const { sign, canonicalizeBodyRelaxed, canonicalizeHeaderRelaxed } = require('../security/dkim');

const generateKeyPair = promisify(crypto.generateKeyPair);

test('DKIM self-check (sign + verify)', async () => {
  const { privateKey } = await generateKeyPair('rsa', { modulusLength: 1024 });
  const privateKeyPem = privateKey.export({ type: 'pkcs1', format: 'pem' });
  const publicKeyPem = crypto.createPublicKey(privateKeyPem).export({ type:'spki', format:'pem' });
  const raw = [
    'From: a@b.com',
    'To: x@y.com',
    'Subject: Hi',
    'Date: Tue, 01 Jan 2024 00:00:00 GMT',
    'Message-ID: <id@b.com>',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'hello',
    ''
  ].join('\r\n');

  const res = sign({
    domain: 'example.com', selector: 's1', privateKeyPem,
    headers: ['from','to','subject','date','message-id','mime-version','content-type']
  }, raw);

  // Verify signature against the same relaxed header block used by signer.
  const headerLine = res.headerLine;
  const i = headerLine.indexOf(': ');
  const dkimVal = headerLine.slice(i + 2);
  const m = dkimVal.match(/b=([^;]+)/);
  const sigB64 = m[1];
  const unsigned = dkimVal.replace(/b=[^;]+/, 'b=');

  const [rawHeaders] = raw.split(/\r\n\r\n/);
  const headerMap = {};
  for (const line of rawHeaders.split(/\r\n/)) {
    const ix = line.indexOf(':');
    if (ix === -1) continue;
    const name = line.slice(0, ix).toLowerCase();
    const value = line.slice(ix + 1);
    if (!headerMap[name]) headerMap[name] = [];
    headerMap[name].push(value);
  }

  const signedHeaders = ['from','to','subject','date','message-id','mime-version','content-type'];
  const canonical = signedHeaders
    .map((name) => canonicalizeHeaderRelaxed(name, headerMap[name][headerMap[name].length - 1]))
    .concat(canonicalizeHeaderRelaxed('dkim-signature', unsigned))
    .join('\r\n');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(canonical, 'utf8');
  const okv = verifier.verify(publicKeyPem, Buffer.from(sigB64, 'base64'));
  ok(okv);
});


