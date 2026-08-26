'use strict';

export default {
  data: {
    to: '+12025550198',
    user: { name: 'Ada' },
      verificationCode: '123456',
      expiresInMinutes: 10,
    idempotencyKey: 'login-code-expiring-v1',
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  },
  expected: { story: 'expiring' },
};
