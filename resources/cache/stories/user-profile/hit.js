'use strict';
export default Object.freeze({
  subject: 'user-profile',
  story: 'hit',
  value: Object.freeze({
    variables: Object.freeze({ tenantId: 'tenant-1', userId: 'user-1' }),
    expected: Object.freeze({ state: 'hit', valuesRedacted: true }),
  }),
  faults: Object.freeze({}),
});
