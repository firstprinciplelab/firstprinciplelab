'use strict';

import Article from '../../Models/Article.js';
import { sendEditorError } from 'rawnode/editor';

function context(req) {
  return {
    actor: req.user,
    actorId: req.user?.id || req.user?._id || null,
    tenantId: req.tenant?.id || req.tenant || process.env.ARTICLE_EDITOR_DEFAULT_TENANT || 'public',
    workspaceId: req.workspace?.id || req.workspace || process.env.ARTICLE_EDITOR_DEFAULT_WORKSPACE || 'articles',
    requestId: req.id || req.requestId,
    transport: 'http',
    signal: req.signal,
  };
}

export default class ArticleEditorController {
  constructor(app) { this.app = app; }

  async edit(req, res) {
    try {
      const article = await Article.findOrFail(req.params.id);
      const ctx = context(req);
      const handle = this.app.resolve('editor.manager')
        .document(article.editorDocumentId)
        .tenant(ctx.tenantId)
        .workspace(ctx.workspaceId)
        .as(ctx.actor)
        .request(ctx.requestId)
        .signal(ctx.signal);

      let document = await handle.get({ create: false });
      if (!document) {
        document = await handle.create({
          id: article.editorDocumentId,
          title: article.get('title') || 'Untitled article',
          status: article.get('status') || 'draft',
          meta: { articleId: String(article.get('_id') || article.get('id')), slug: article.get('slug') },
          blocks: [{ id: 'opening', type: 'paragraph', children: [{ text: article.get('excerpt') || '' }] }],
        });
      }

      return res.view('articles.edit', {
        article: article.toJSON(),
        document,
        etag: `"editor-${document.id}-v${document.version}"`,
        currentUser: req.user,
      });
    } catch (error) {
      return sendEditorError(res, error, { exposeInternal: process.env.NODE_ENV !== 'production' });
    }
  }

  async show(req, res) {
    try {
      const article = await Article.findOrFail(req.params.id);
      const ctx = context(req);
      const document = await this.app.resolve('editor').get(article.editorDocumentId, { context: ctx, create: false });
      if (!document || document.status !== 'published') return res.status(404).view('errors.404');
      const html = await this.app.resolve('editor').renderHtml(document, { context: ctx });
      return res.view('articles.show', { article: article.toJSON(), document, html });
    } catch (error) {
      return sendEditorError(res, error, { exposeInternal: process.env.NODE_ENV !== 'production' });
    }
  }
}
