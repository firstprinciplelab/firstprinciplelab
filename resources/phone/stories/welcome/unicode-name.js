'use strict';

export default {
  data: {
    to: '+12025550198',
    user: { name: 'Élodie 世界' },
    message: 'Welcome is ready.',
    reference: 'RN-1024',
    url: 'https://example.test/phone/welcome',
    idempotencyKey: 'welcome-unicode-name-v1',
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  },
  expected: { story: 'unicode-name' },
};
