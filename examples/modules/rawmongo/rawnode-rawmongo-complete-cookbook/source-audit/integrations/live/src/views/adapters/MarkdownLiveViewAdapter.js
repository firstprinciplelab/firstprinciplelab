'use strict';

import { LiveViewError } from '../LiveViewError.js';

export class MarkdownLiveViewAdapter {
  constructor(options = {}) {
    this.name = 'RawNode Markdown Live View Adapter';
    this.aliases = Object.freeze(['md']);
    this.options = options;
  }

  async render(context) {
    assertViewMethod(context, 'compileMarkdown');
    const compiled = await context.view.compileMarkdown(
      context.descriptor.name,
      context.markdownData(),
      context.markdownOptions(),
    );

    return context.result(compiled?.html || '', {
      title: compiled?.title || null,
      meta: compiled?.meta || Object.create(null),
      toc: compiled?.toc || [],
      filePath: compiled?.filePath || null,
      sourceBytes: Buffer.byteLength(String(compiled?.markdown || '')),
    });
  }

  async inspect(context) {
    const result = await this.render(context);
    return Object.freeze({
      format: 'markdown',
      view: result.view,
      trust: result.trust,
      title: result.title,
      toc: result.toc,
      meta: result.meta,
      filePath: context.production ? null : result.filePath,
      sourceBytes: result.sourceBytes,
      htmlBytes: result.htmlBytes,
    });
  }

  async warm(context) {
    await this.render(context);
    return true;
  }
}

function assertViewMethod(context, method) {
  if (typeof context?.view?.[method] === 'function') return;
  throw new LiveViewError(`RawNode View.${method}() is required for Markdown Live views.`, {
    code: 'LIVE_VIEW_ENGINE_REQUIRED',
    status: 503,
    details: { format: 'markdown', method },
  });
}

export default MarkdownLiveViewAdapter;
