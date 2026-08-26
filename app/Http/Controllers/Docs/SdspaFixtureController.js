'use strict';

import { setTimeout as delay } from 'node:timers/promises';

export default class SdspaFixtureController {
  async render(req, res, view, options = {}) {
    return res.docs(
      view,
      {
        docsVersion: '1.x',
        docsBase: '/docs/1.x',
        docsShellBuild:
          process.env.DOCS_SHELL_BUILD || '20260721.12',
      },
      {
        layout: 'layouts/docs',
        toc: true,
        tocDepth: 3,
        morph: false,
        sdspaRegions: ['#layout-menu'],
        ...options,
      },
    );
  }

  async assets(req, res) {
    return this.render(
      req,
      res,
      'docs.sdspa-fixtures.assets',
      { pageModules: ['docs', 'acceptance-fixture'] },
    );
  }

  async second(req, res) {
    return this.render(
      req,
      res,
      'docs.sdspa-fixtures.second',
      { pageModules: ['docs', 'acceptance-fixture'] },
    );
  }

  async slow(req, res) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    return this.render(req, res, 'docs.sdspa-fixtures.slow');
  }

  async fast(req, res) {
    return this.render(req, res, 'docs.sdspa-fixtures.fast');
  }

  async plain(req, res) {
    return this.render(
      req,
      res,
      'docs.sdspa-fixtures.plain',
      { pageModules: ['docs'] },
    );
  }

  async relativeAssets(req, res) {
    return this.render(
      req,
      res,
      'docs.sdspa-fixtures.relative-assets',
      { pageModules: ['docs', 'acceptance-fixture'] },
    );
  }

  async slowAssets(req, res) {
    await delay(350);
    return this.assets(req, res);
  }

  async styleFailure(req, res) {
    return this.render(req, res, 'docs.sdspa-fixtures.style-failure');
  }

  async scriptFailure(req, res) {
    return this.render(req, res, 'docs.sdspa-fixtures.script-failure');
  }

  async missingModule(req, res) {
    return this.render(
      req,
      res,
      'docs.sdspa-fixtures.missing-module',
      { pageModules: ['docs', 'definitely-not-registered'] },
    );
  }

  async layoutMismatch(req, res) {
    return this.render(
      req,
      res,
      'docs.sdspa-fixtures.assets',
      {
        sdspaLayoutKey: 'rawnode.test.incompatible-layout',
        pageModules: ['docs', 'acceptance-fixture'],
      },
    );
  }
}
