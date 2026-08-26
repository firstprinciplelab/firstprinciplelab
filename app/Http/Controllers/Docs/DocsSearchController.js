'use strict';

import { getDocsRuntime } from '#services/Docs/DocsRuntime.js';

export default class DocsSearchController {
  static dependencies = ['app'];
  constructor(app = null) { this.app = app; }

  async index(req, res) {
    const runtime = await (safeResolve(this.app, 'docs') || getDocsRuntime({ root: this.app?.rootPath || process.cwd() })).ready();
    const query = queryValue(req, 'q');
    const limit = Number(queryValue(req, 'limit') || runtime.config.search.maxResults);
    try {
      const results = runtime.search.search(query, { limit });
      runtime.metrics.increment('search_total');
      res.header('Cache-Control', 'private, no-store');
      return res.json({ ok: true, query: String(query || ''), count: results.length, results });
    } catch (error) {
      runtime.metrics.error(error);
      return res.status(error?.code === 'DOCS_SEARCH_QUERY_TOO_LARGE' ? 413 : 422).json({
        ok: false,
        error: { code: error?.code || 'DOCS_SEARCH_FAILED', message: error?.message || 'Documentation search failed.' },
      });
    }
  }
}

function queryValue(req, key) {
  if (req?.query && typeof req.query === 'object') return req.query[key] ?? '';
  try { return new URL(req?.url || '/', 'http://rawnode.local').searchParams.get(key) || ''; } catch { return ''; }
}
function safeResolve(app, key) { try { return app?.resolve?.(key) || null; } catch { return null; } }
