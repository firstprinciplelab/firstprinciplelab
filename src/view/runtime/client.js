'use strict';

import { HydrationScope } from '../../../resources/assets/js/view/universal/runtime/HydrationScope.js';
import { hydrateBindings } from '../../../resources/assets/js/view/universal/runtime/hydrateBindings.js';

/**
 * Backward-compatible RawNode View hydration entrypoint.
 * Existing callers keep hydrate(root, bindings, ctx, Reactive); the returned
 * scope now owns every effect and exposes deterministic disposal.
 */
export function hydrate(root, bindings, ctx = Object.create(null), Reactive = null, options = {}) {
  const scope = options.scope instanceof HydrationScope
    ? options.scope
    : new HydrationScope({ id: options.id || 'rawnode-view-compat', root, context: ctx }).activate();
  const report = hydrateBindings(root, bindings, ctx, {
    ...options,
    scope,
    Reactive,
    allowRawHtml: options.allowRawHtml !== false,
    strictMarkers: options.strictMarkers === true,
  });
  return Object.assign(scope, { textParts: report.textParts, htmlParts: report.htmlParts, report });
}

if (typeof globalThis !== 'undefined') {
  globalThis.RawnodeViewRuntime = globalThis.RawnodeViewRuntime || {};
  globalThis.RawnodeViewRuntime.hydrate = hydrate;
}

export default hydrate;
