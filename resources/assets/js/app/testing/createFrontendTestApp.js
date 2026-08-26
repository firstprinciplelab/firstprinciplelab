'use strict';

// resources/assets/js/app/testing/createFrontendTestApp.js
export async function createFrontendTestApp(factory) {
  const application = factory();
  await application.boot();
  return { application, async close() { await application.close('test complete'); } };
}
