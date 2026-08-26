'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import RawnodeReactiveHomePage from '../../../app/Sdspa/Pages/RawnodeReactiveHomePage.js';

test('rawnode-reactive-home-page SDSPA definition is deterministic', () => {
  const page = new RawnodeReactiveHomePage();
  assert.equal(page.id, 'rawnode-reactive-home-page');
  assert.ok(page.view);
  assert.ok(page.layout);
});
