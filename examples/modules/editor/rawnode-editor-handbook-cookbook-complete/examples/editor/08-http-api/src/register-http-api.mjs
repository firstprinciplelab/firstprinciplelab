'use strict';

import { registerEditorRoutes } from 'rawnode/editor';

export default function registerEditorHttpRoutes(router, app) {
  return registerEditorRoutes(router, app, {
    config: app.resolve('editor.config'),
    protocol: app.resolve('editor.protocol'),
  });
}
