'use strict';

import { Router } from '#Router';
import DocsController from '../app/Http/Controllers/Docs/DocsController.js';

const controller = new DocsController(globalThis.app || null);
const DOCS_VERSION_RE = /^[a-z0-9][a-z0-9._-]*$/i;

function normalizeVersion(value) {
  const version = String(value || '1.x').trim();
  return DOCS_VERSION_RE.test(version) ? version : '1.x';
}

Router.get('/docs', async (_req, res) => {
  return res.redirect('/docs/1.x/introduction');
});

Router.get('/docs/:version', async (req, res) => {
  const version = normalizeVersion(req?.params?.version);
  return res.redirect(`/docs/${encodeURIComponent(version)}/introduction`);
});

Router.get('/docs/:version/:module', async (req, res) => {
  return await controller.show(req, res);
});

Router.get('/docs/:version/:module/:page', async (req, res) => {
  return await controller.show(req, res);
});

Router.get('/docs/:version/:module/:section/:page', async (req, res) => {
  req.params.page = `${req.params.section}/${req.params.page}`;
  return await controller.show(req, res);
});

export default Router;
