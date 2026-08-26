'use strict';

export default {
  data: {
    to: '+12025550198',
    user: { name: 'Ada' },
    message: 'This intentionally long message demonstrates deterministic multi-segment analysis. This intentionally long message demonstrates deterministic multi-segment analysis. This intentionally long message demonstrates deterministic multi-segment analysis. This intentionally long message demonstrates deterministic multi-segment analysis. This intentionally long message demonstrates deterministic multi-segment analysis.',
    reference: 'RN-1024',
    url: 'https://example.test/phone/order-ready',
    idempotencyKey: 'order-ready-multiple-segments-v1',
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  },
  expected: { story: 'multiple-segments' },
};
