'use strict';
export default Object.freeze({
  subject: 'product-catalog',
  story: 'default',
  value: Object.freeze({
    variables: Object.freeze({ tenantId: 'tenant-1', locale: 'en', page: 1, filtersHash: 'default' }),
    expected: Object.freeze({ state: 'miss-then-hit', valuesRedacted: true }),
  }),
  faults: Object.freeze({}),
});
