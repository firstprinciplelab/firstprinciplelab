'use strict';

import {
  viewDocumentationCoverage,
  viewDocumentationManifest,
  viewDocumentationSearchIndex,
  viewDocumentationSitemap,
} from '../../../../Support/Docs/ViewDocumentationContext.js';

function etag(value) {
  const text = JSON.stringify(value);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `W/\"view-docs-${(hash >>> 0).toString(16)}\"`;
}

function sendJson(req, res, value, cacheControl = 'public, max-age=300, stale-while-revalidate=3600') {
  const tag = etag(value);
  if (String(req?.headers?.['if-none-match'] || '') === tag) {
    return res.status(304).send('');
  }
  res.header('ETag', tag);
  res.header('Cache-Control', cacheControl);
  return res.json(value);
}

export default class ViewDocsController {
  async searchIndex(req, res) {
    return sendJson(req, res, {
      schemaVersion: 1,
      product: 'rawnode-view',
      version: '1.x',
      records: viewDocumentationSearchIndex(),
    });
  }

  async sitemap(req, res) {
    return sendJson(req, res, {
      schemaVersion: 1,
      product: 'rawnode-view',
      entries: viewDocumentationSitemap(),
    });
  }

  async manifest(req, res) {
    return sendJson(req, res, viewDocumentationManifest(), 'public, max-age=60');
  }

  async health(req, res) {
    const coverage = viewDocumentationCoverage();
    return sendJson(req, res, {
      ok: coverage.pages === 150 && coverage.missingSourceRefs.length === 0,
      product: 'rawnode-view',
      documentation: coverage,
      sdspa: true,
      rendering: 'markdown+docs',
      generatedAt: new Date().toISOString(),
    }, 'no-store');
  }
}
