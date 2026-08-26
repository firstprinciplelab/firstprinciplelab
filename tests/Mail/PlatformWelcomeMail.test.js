'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import PlatformWelcomeMail from '../../app/Mail/Transactional/PlatformWelcomeMail.js';

test('PlatformWelcomeMail exposes enterprise mailable contracts', async () => {
  const mail = new PlatformWelcomeMail({ user: { name: 'Ada' }, actionUrl: 'https://example.test' });
  assert.equal(typeof mail.envelope, 'function');
  assert.equal(typeof mail.content, 'function');
  assert.equal(typeof mail.variables, 'function');
  assert.equal((await mail.resolveContext()).category, 'transactional');
});
