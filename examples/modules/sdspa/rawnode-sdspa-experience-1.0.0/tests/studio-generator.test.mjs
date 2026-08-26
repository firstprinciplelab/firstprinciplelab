'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { SdspaGenerator } from './fixtures/sdspa-server/studio/generation/SdspaGenerator.js';

const generator = new SdspaGenerator({ root: process.cwd() });

test('minimal page generation creates only a page definition and a view', () => {
  const files = generator.files('page', 'AboutPage', {});
  assert.deepEqual(Object.keys(files).sort(), [
    'app/Sdspa/Pages/AboutPage.js',
    'resources/views/sdspa/pages/about.rnv',
  ]);
  const page = files['app/Sdspa/Pages/AboutPage.js'];
  assert.match(page, /static path = '\/about'/);
  assert.match(page, /static view = 'sdspa\.pages\.about'/);
  assert.doesNotMatch(page, /layoutTarget|buildId|compatibilityKey|preserveScroll|titleStrategy/);
});

test('page browser module and route are generated only when explicitly requested', () => {
  const files = generator.files('page', 'ReportsPage', { module: true, route: true });
  assert.ok(files['app/Sdspa/Modules/ReportsPageModule.js']);
  assert.ok(files['resources/assets/js/sdspa/app/modules/reports.js']);
  assert.ok(files['routes/sdspa/reports.js']);
  assert.match(files['routes/sdspa/reports.js'], /\.sdspa\('\/reports', ReportsPage\)/);
});

test('application generation is convention-first and does not create a browser module by default', () => {
  const files = generator.files('application', 'Portal', {});
  assert.ok(files['app/Sdspa/Applications/PortalApplication.js']);
  assert.ok(files['app/Sdspa/Pages/PortalHomePage.js']);
  assert.ok(files['app/Sdspa/Layouts/PortalLayout.js']);
  assert.ok(files['resources/views/layouts/sdspa/portal.rnv']);
  assert.ok(files['resources/views/sdspa/pages/portal/index.rnv']);
  assert.equal(Object.keys(files).some((name) => name.includes('/Modules/')), false);
  assert.equal(Object.keys(files).some((name) => name.startsWith('routes/')), false);
});
