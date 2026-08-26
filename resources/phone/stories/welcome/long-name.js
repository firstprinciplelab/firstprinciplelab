'use strict';

export default {
  data: {
    to: '+12025550198',
    user: { name: 'Alexandria-Cassandra Montgomery-Wellington' },
    message: 'Welcome is ready.',
    reference: 'RN-1024',
    url: 'https://example.test/phone/welcome',
    idempotencyKey: 'welcome-long-name-v1',
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  },
  expected: { story: 'long-name' },
};
