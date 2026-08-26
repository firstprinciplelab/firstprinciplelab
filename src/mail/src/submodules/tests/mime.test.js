'use strict';

const { test } = require('node:test');
const { strictEqual, ok } = require('node:assert/strict');
const { MailMessage } = require('../mail/MailMessage');

test('MIME builder creates multipart/alternative for text+html', async () => {
  const msg = MailMessage.from('a@b.com').to('x@y.com')
    .subject('Hello').text('hi').html('<b>hi</b>');
  const { stream } = await msg.toMimeStream(null);
  const chunks = [];
  await new Promise((res, rej) => { stream.on('data', d => chunks.push(Buffer.from(d))); stream.on('end', res); stream.on('error', rej); });
  const raw = Buffer.concat(chunks).toString('utf8');
  ok(/Content-Type: multipart\/alternative; boundary="/.test(raw));
  ok(/Content-Transfer-Encoding: quoted-printable/.test(raw));
});


