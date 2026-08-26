'use strict';

export default {
  data: {
    to: '+12025550198',
    user: { name: 'Ada' },
    message: 'New Login is ready.',
    reference: 'RN-1024',
    url: 'https://example.test/phone/new-login',
    idempotencyKey: 'new-login-default-v1',
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  },
  expected: { story: 'default' },
};
