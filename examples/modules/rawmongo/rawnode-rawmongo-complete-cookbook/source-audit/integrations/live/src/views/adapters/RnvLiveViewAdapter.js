'use strict';

import { LiveViewError } from '../LiveViewError.js';

export class RnvLiveViewAdapter {
  constructor(options = {}) {
    this.name = 'RawNode RNV Live View Adapter';
    this.aliases = Object.freeze(['view', 'html']);
    this.options = options;
  }

  async render(context) {
    assertViewMethod(context, 'render');
    const html = await context.view.render(
      context.descriptor.name,
      context.rnvData(),
      context.descriptor.options?.render || null,
    );
    return context.result(html);
  }

  async inspect(context) {
    return Object.freeze({
      format: 'rnv',
      view: context.descriptor.name,
      legacy: context.descriptor.legacyString === true,
      options: context.descriptor.options,
    });
  }

  async warm(context) {
    if (typeof context.view?.loadView === 'function') {
      await context.view.loadView(context.descriptor.name);
      return true;
    }
    await this.render(context);
    return true;
  }
}

function assertViewMethod(context, method) {
  if (typeof context?.view?.[method] === 'function') return;
  throw new LiveViewError(`RawNode View.${method}() is required for RNV Live views.`, {
    code: 'LIVE_VIEW_ENGINE_REQUIRED',
    status: 503,
    details: { format: 'rnv', method },
  });
}

export default RnvLiveViewAdapter;
