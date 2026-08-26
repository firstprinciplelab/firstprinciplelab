'use strict';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeDecode(segment) {
  const raw = String(segment ?? '');
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export default class DocsController {
  constructor(app = null) {
    this.app = app;
  }

  async index(req, res) {
    return this._renderPage(req, res, 'index');
  }

  async show(req, res) {
    const slug = this._normalizeSlug(req?.params?.slug);
    return this._renderPage(req, res, slug || 'index');
  }

  _wantsMarkdown(req) {
    const format = String(req?.input?.('format', '') ?? '').trim().toLowerCase();
    if (format === 'md' || format === 'markdown') return true;

    const accept = String(req?.header?.('accept', '') ?? '').toLowerCase();
    if (!accept) return false;

    const wantsMd = accept.includes('text/markdown');
    const wantsHtml = accept.includes('text/html') || accept.includes('*/*');

    return wantsMd && !wantsHtml;
  }

  _invalidPathError() {
    const err = new Error('Invalid documentation path');
    err.statusCode = 400;
    return err;
  }

  _normalizeSlug(input) {
    const raw = Array.isArray(input) ? input.join('/') : String(input ?? '');

    let slug = raw.replace(/\\/g, '/').trim();
    slug = slug.replace(/^\/+|\/+$/g, '');
    slug = slug.replace(/\.md$/i, '');

    if (!slug) return 'index';

    const safe = [];
    const parts = slug.split('/').filter(Boolean);

    for (const part of parts) {
      const decoded = safeDecode(part).trim();

      if (!decoded || decoded === '.' || decoded === '..') {
        throw this._invalidPathError();
      }

      if (decoded.includes('/') || decoded.includes('\\') || decoded.includes('\0')) {
        throw this._invalidPathError();
      }

      safe.push(decoded);
    }

    return safe.length ? safe.join('/') : 'index';
  }

  _titleFromSlug(slug) {
    if (!slug || slug === 'index') return 'Documentation';

    const tail = String(slug).split('/').pop() || 'Documentation';
    return tail
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (m) => m.toUpperCase());
  }

  _buildPageData(slug) {
    return {
      slug,
      docPath: slug,
      missingPath: slug,
      title: this._titleFromSlug(slug),
    };
  }

  async _renderPage(req, res, slug) {
    const viewName = `docs/${slug}`;
    const data = this._buildPageData(slug);

    if (this._wantsMarkdown(req)) {
      try {
        return await res.markdown(viewName, data);
      } catch (err) {
        if (err?.code === 'ENOENT') return this._notFound(req, res, slug);
        throw err;
      }
    }

    try {
      return await res.docs(viewName, data);
    } catch (err) {
      if (err?.code !== 'ENOENT') throw err;

      // Graceful fallback when the page exists but layouts/docs.rnv has not been added yet.
      try {
        return await res.docs(viewName, data, { layout: false });
      } catch (fallbackErr) {
        if (fallbackErr?.code === 'ENOENT') return this._notFound(req, res, slug);
        throw fallbackErr;
      }
    }
  }

  async _notFound(req, res, slug) {
    const data = {
      ...this._buildPageData(slug),
      title: 'Documentation Not Found',
    };

    if (this._wantsMarkdown(req)) {
      try {
        return await res.status(404).markdown('docs/404', data);
      } catch (err) {
        if (err?.code !== 'ENOENT') throw err;
        return res
          .status(404)
          .header('Content-Type', 'text/markdown; charset=utf-8')
          .send(`# Documentation Not Found\n\nThe page \`${slug}\` does not exist.\n`);
      }
    }

    try {
      return await res.status(404).docs('docs/404', data);
    } catch (err) {
      if (err?.code === 'ENOENT') {
        try {
          return await res.status(404).docs('docs/404', data, { layout: false });
        } catch (inner) {
          if (inner?.code !== 'ENOENT') throw inner;
          return res
            .status(404)
            .send(`<h1>Documentation Not Found</h1><p>The page <code>${escapeHtml(slug)}</code> does not exist.</p>`);
        }
      }

      throw err;
    }
  }
}
