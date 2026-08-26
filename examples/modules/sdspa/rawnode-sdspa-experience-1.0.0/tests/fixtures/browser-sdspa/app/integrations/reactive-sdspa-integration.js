'use strict';
export async function activate(context = {}) {
  const runtime = globalThis.RawNode?.reactive || globalThis.rawnode?.reactive || null;
  const method = runtime?.activatePage || runtime?.mount || runtime?.start;
  if (typeof method === 'function') await method.call(runtime, { ...context, navigationAuthority: false });
  return async () => { const cleanup = runtime?.deactivatePage || runtime?.unmount || runtime?.stop; if (typeof cleanup === 'function') await cleanup.call(runtime, context); };
}
export async function deactivate(context = {}) { const runtime = globalThis.RawNode?.reactive || globalThis.rawnode?.reactive || null; const cleanup = runtime?.deactivatePage || runtime?.unmount || runtime?.stop; if (typeof cleanup === 'function') await cleanup.call(runtime, context); }
