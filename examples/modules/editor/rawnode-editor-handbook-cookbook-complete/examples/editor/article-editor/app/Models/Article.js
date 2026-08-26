'use strict';

import { EditorNotFoundError } from '#editor';

/**
 * Article is an application-domain wrapper around an Editor document.
 * Persistence remains owned by the injected EditorEngine, which is backed by
 * RawMongo in the production profile.
 */
export class Article {
  constructor(engine, document, context = {}) {
    if (!engine) throw new TypeError('Article requires an EditorEngine.');
    if (!document?.id) throw new TypeError('Article requires an Editor document.');
    this.engine = engine;
    this.document = document;
    this.context = Object.freeze({ ...context });
  }

  static async create(engine, input = {}, context = {}) {
    const document = await engine.create({
      id: input.id,
      title: input.title || 'Untitled article',
      status: input.status || 'draft',
      meta: {
        slug: input.slug || null,
        excerpt: input.excerpt || '',
        kind: 'article',
        ...(input.meta || {}),
      },
      blocks: input.blocks,
    }, context);
    return new Article(engine, document, context);
  }

  static async find(engine, id, context = {}) {
    const document = await engine.get(id, { ...context, create: false });
    return document ? new Article(engine, document, context) : null;
  }

  static async findOrFail(engine, id, context = {}) {
    const article = await this.find(engine, id, context);
    if (!article) throw new EditorNotFoundError(`Article ${id} was not found.`, {
      code: 'ARTICLE_NOT_FOUND',
      details: { id: String(id) },
    });
    return article;
  }

  get id() { return this.document.id; }
  get version() { return this.document.version; }
  get title() { return this.document.title; }
  get status() { return this.document.status; }

  async apply(operation, context = {}) {
    const result = await this.engine.apply(this.id, operation, { ...this.context, ...context });
    this.document = result.document;
    return result;
  }

  async publish(context = {}) {
    const saved = await this.engine.save({
      ...this.document,
      status: 'published',
      meta: { ...this.document.meta, publishedAt: new Date().toISOString() },
    }, {
      ...this.context,
      ...context,
      expectedVersion: this.version,
    });
    this.document = saved;
    return saved;
  }

  revisions(options = {}) {
    return this.engine.revisions(this.id, { ...this.context, ...options });
  }

  renderHtml(options = {}) {
    return this.engine.renderHtml(this.document, { ...this.context, ...options });
  }

  toJSON() { return this.document; }
}

export default Article;
