'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import HomeController from '../../app/Http/Controllers/HomeController.js';

test('landing controller publishes versioned, production-safe URL defaults', async () => {
  let rendered = null;
  const response = {
    render(view, data) {
      rendered = { view, data };
      return rendered;
    },
  };

  await new HomeController().index({}, response);

  assert.equal(rendered.view, 'home');
  assert.equal(rendered.data.docsVersion, '1.x');
  assert.equal(rendered.data.docsUrl, '/docs/1.x');
  assert.equal(rendered.data.quickStartUrl, '/docs/1.x/quick-start');
  assert.equal(rendered.data.apiUrl, '/docs/1.x/api');
  assert.equal(rendered.data.docsSearchUrl, '/docs/search');
  assert.equal(rendered.data.configurationUrl, rendered.data.configUrl);
  assert.equal(rendered.data.testingUrl, rendered.data.testUrl);
  assert.equal(rendered.data.homeAssetVersion, '4');
  assert.equal(rendered.data.canonicalUrl, '');
});
