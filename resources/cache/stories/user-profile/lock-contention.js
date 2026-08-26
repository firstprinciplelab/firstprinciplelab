'use strict';
export default Object.freeze({
  subject: 'user-profile',
  story: 'lock-contention',
  value: Object.freeze({
    variables: Object.freeze({ tenantId: 'tenant-1', userId: 'user-1' }),
    expected: Object.freeze({ state: 'lock-contention', valuesRedacted: true }),
  }),
  faults: Object.freeze({}),
});
