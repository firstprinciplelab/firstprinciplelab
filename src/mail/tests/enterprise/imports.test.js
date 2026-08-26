'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('package root exports enterprise surface', () => {
  const mail = require('../..');
  assert.equal(typeof mail.Mail, 'function');
  assert.equal(typeof mail.MailJobQueue, 'function');
  assert.equal(typeof mail.DeliverabilityManager, 'function');
  assert.equal(typeof mail.MailServiceProvider, 'function');
});
