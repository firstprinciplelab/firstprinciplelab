'use strict';

import { createFakeHelperRuntime, HelperContextHarness } from '../src/helpers/testing/index.js';

const runtime = createFakeHelperRuntime({
  services: {
    config: { get: (key) => ({ 'app.name': 'RawNode' })[key] },
  },
});
const request = new HelperContextHarness(runtime)
  .http({ id: 'request-1', user: { id: 'user-1' } }, {})
  .tenant('tenant-1')
  .helpers();

console.log(request.invoke('requestId'));
console.log(request.invoke('user'));
console.log(request.invoke('tenant'));
console.log(request.invoke('config', 'app.name'));
await runtime.close();
