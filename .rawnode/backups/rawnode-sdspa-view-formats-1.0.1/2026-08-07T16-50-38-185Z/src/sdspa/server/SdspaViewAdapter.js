'use strict';

import { safeResolve } from '../support.js';
import { SdspaRenderError } from '../errors/index.js';

/**
 * Thin adapter over RawNode View. It does not own template compilation or caches;
 * it only normalizes the async rendering contract used by SDSPA.
 */
export class SdspaViewAdapter {
  constructor(options = {}) {
    this.app = options.app || null;
    this.view = options.view || null;
  }

  resolve(app = this.app) {
    return this.view
      || safeResolve(app, 'view')
      || safeResolve(app, 'rawview')
      || safeResolve(app, 'view.engine')
      || null;
  }

  available(app = this.app) {
    const view = this.resolve(app);
    return Boolean(view && typeof view.render === 'function');
  }

  async render(name, data = {}, options = {}) {
    const app = options.app || this.app;
    const view = this.resolve(app);
    if (!view || typeof view.render !== 'function') {
      throw new SdspaRenderError(`RawNode View is required to render SDSPA view '${String(name)}'.`, {
        code: 'SDSPA_VIEW_SERVICE_MISSING',
        details: { view: String(name) },
      });
    }
    return String(await view.render(String(name), data || {}, options.renderOptions || options.options || null));
  }
}

export default SdspaViewAdapter;
