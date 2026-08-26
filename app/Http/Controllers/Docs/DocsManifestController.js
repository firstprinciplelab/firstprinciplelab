'use strict';

import { getDocsRuntime } from '#services/Docs/DocsRuntime.js';
import { escapeHtml } from '#services/Docs/DocsSecurity.js';

export default class DocsManifestController {
  static dependencies = ['app'];
  constructor(app = null) { this.app = app; }

  async manifest(_req, res) {
    const runtime = await this.runtime();
    res.header('Cache-Control', 'public, max-age=60, must-revalidate');
    return res.json({ ok: true, manifest: runtime.manifest.publicSnapshot() });
  }

  async sitemap(_req, res) {
    const runtime = await this.runtime();
    const base = String(process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    const urls = runtime.catalog.list().map((page) => `<url><loc>${escapeHtml(base + page.route)}</loc>${page.lastModified ? `<lastmod>${escapeHtml(page.lastModified)}</lastmod>` : ''}</url>`).join('');
    res.header('Content-Type', 'application/xml; charset=utf-8');
    res.header('Cache-Control', 'public, max-age=300, must-revalidate');
    return res.send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
  }

  async health(_req, res) {
    const runtime = await this.runtime();
    return res.status(runtime.health().ok ? 200 : 503).json(runtime.health());
  }

  async runtime() {
    const resolved = safeResolve(this.app, 'docs');
    return await (resolved || getDocsRuntime({ root: this.app?.rootPath || process.cwd() })).ready();
  }
}
function safeResolve(app, key) { try { return app?.resolve?.(key) || null; } catch { return null; } }
