'use strict';

const { test } = require('node:test');
const { strictEqual } = require('node:assert/strict');
const { MailMessage } = require('../mail/MailMessage');

test('header injection is sanitized', () => {
  const msg = MailMessage.from('a@b.com').to('x@y.com').header('X-Test\r\nEvil', 'ok\r\nbad');
  strictEqual(Object.keys(msg.headers).includes('X-TestEvil'), true);
  strictEqual(msg.headers['X-TestEvil'].includes('\n'), false);
});


