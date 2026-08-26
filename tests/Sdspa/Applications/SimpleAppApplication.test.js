'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import SimpleAppHomePage from '../../../app/Sdspa/Pages/SimpleAppHomePage.js';

test('simple-app-home-page SDSPA definition is deterministic', () => {
  const page = new SimpleAppHomePage();
  assert.equal(page.id, 'simple-app-home-page');
  assert.ok(page.view);
  assert.ok(page.layout);
});
