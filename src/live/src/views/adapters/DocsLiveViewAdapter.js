'use strict';

import { LiveViewError } from '../LiveViewError.js';

export class DocsLiveViewAdapter {
  constructor(options = {}) {
    this.name = 'RawNode Docs Live View Adapter';
    this.aliases = Object.freeze(['documentation', 'docs-markdown']);
    this.options = options;
  }

  async render(context) {
    assertViewMethod(context, 'renderDocs');
    const options = context.markdownOptions({
      ...(context.descriptor.options?.layout !== undefined
        ? { layout: context.descriptor.options.layout }
        : {}),
    });

    const html = await context.view.renderDocs(
      context.descriptor.name,
      context.docsData(),
      options,
    );

    return context.result(html, {
      title: context.descriptor.options?.title || null,
    });
  }

  async inspect(context) {
    return Object.freeze({
      format: 'docs',
      view: context.descriptor.name,
      trust: context.descriptor.trust,
      layout: context.descriptor.options?.layout ?? 'layouts/docs',
      options: context.descriptor.options,
    });
  }

  async warm(context) {
    await this.render(context);
    return true;
  }
}

function assertViewMethod(context, method) {
  if (typeof context?.view?.[method] === 'function') return;
  throw new LiveViewError(`RawNode View.${method}() is required for docs-oriented Live views.`, {
    code: 'LIVE_VIEW_ENGINE_REQUIRED',
    status: 503,
    details: { format: 'docs', method },
  });
}

export default DocsLiveViewAdapter;
