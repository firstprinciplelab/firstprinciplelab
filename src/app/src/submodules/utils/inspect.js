"use strict";

// Helpers that an app.inspect() can call to render config & routes summaries.
function summarizeConfig(cfg) {
  const c = { ...cfg };
  if (c.tls && c.tls.key) c.tls.key = "[redacted]";
  if (c.tls && c.tls.cert) c.tls.cert = "[redacted]";
  return c;
}
function summarizeRoutes(routes) {
  // routes: [{ method, path, hooks:[], handlerId }]
  return routes.map(r => ({ method: r.method, path: r.path, hooks: (r.hooks||[]).length, handlerId: r.handlerId||null }));
}

export default { summarizeConfig, summarizeRoutes };
export  { summarizeConfig, summarizeRoutes };
