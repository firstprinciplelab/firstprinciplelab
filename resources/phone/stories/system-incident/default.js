'use strict';

export default {
  data: {
    to: '+12025550198',
    user: { name: 'Ada' },
    message: 'System Incident is ready.',
    reference: 'RN-1024',
    url: 'https://example.test/phone/system-incident',
    idempotencyKey: 'system-incident-default-v1',
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  },
  expected: { story: 'default' },
};
