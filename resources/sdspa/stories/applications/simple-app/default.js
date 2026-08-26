'use strict';
export default Object.freeze({
  subject: 'simple-app-home-page',
  name: 'default',
  url: '/simple-app',
  method: 'GET',
  variables: { title: 'SimpleAppHomePage', content: 'Deterministic SDSPA story.' },
  state: {},
  expected: { status: 200 },
});
