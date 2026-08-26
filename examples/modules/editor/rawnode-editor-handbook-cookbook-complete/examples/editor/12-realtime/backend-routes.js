'use strict';

import { registerEditorRealtimeRoutes } from '../_support/enterprise-source.js';

export default function registerEditorWebSocketRoutes(router, app) {
  const runtime = app.resolve('rawnode.editor.enterprise');
  return registerEditorRealtimeRoutes(router, runtime.gateway, {
    namespace: '/editor',
    namePrefix: 'editor.',
  });
}
