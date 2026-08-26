'use strict';
export default Object.freeze({
  subject: 'user-profile',
  story: 'redis-unavailable',
  value: Object.freeze({
    variables: Object.freeze({ tenantId: 'tenant-1', userId: 'user-1' }),
    expected: Object.freeze({ state: 'redis-unavailable', valuesRedacted: true }),
  }),
  faults: Object.freeze({ redis: 'unavailable' }),
});
