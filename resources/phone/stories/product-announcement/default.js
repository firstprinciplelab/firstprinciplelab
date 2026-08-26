'use strict';

export default {
  data: {
    to: '+12025550198',
    user: { name: 'Ada' },
    message: 'Product Announcement is ready.',
    reference: 'RN-1024',
    url: 'https://example.test/phone/product-announcement',
    idempotencyKey: 'product-announcement-default-v1',
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  },
  consent: { granted: true, source: 'story' },
  expected: { story: 'default' },
};
