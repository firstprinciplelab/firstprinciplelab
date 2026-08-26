'use strict';

const { test } = require('node:test');
const { ok } = require('node:assert/strict');
const { createServer } = require('./smtp_stub');
const { SmtpDriver } = require('../drivers/smtp');
const { MailMessage } = require('../mail/MailMessage');

test('SMTP happy path (AUTH LOGIN, DATA)', async (t) => {
  const server = createServer({ starttls: false });
  await new Promise(r => server.listen(2525, r));

  try {
    const drv = new SmtpDriver();
    await drv.init({ host: '127.0.0.1', port: 2525, secure: false, auth: { user: 'user', pass: 'pass' }, pool: { max: 1 } });
    const msg = MailMessage.from('a@b.com').to('x@y.com').subject('Test').text('hello');
    const res = await drv.send(msg);
    ok(!!res && res.provider === 'smtp');
    await drv.close();
  } finally {
    server.close();
  }
});


