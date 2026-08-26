'use strict';

/**
 * The Core EditorRealtimeBridge owns inbound Editor listeners. This route file
 * publishes outbound contracts only, so it does not create duplicate handlers.
 */
export function registerRoutes(routes) {
  routes.ws.namespace('/editor', (ws) => {
    ws.outbound('editor:joined', { name: 'article.editor.joined' });
    ws.outbound('editor:op:ack', { name: 'article.editor.operation.ack' });
    ws.outbound('editor:op', { name: 'article.editor.operation.broadcast' });
    ws.outbound('editor:cursor', { name: 'article.editor.cursor' });
    ws.outbound('editor:presence:joined', { name: 'article.editor.presence.joined' });
    ws.outbound('editor:presence:left', { name: 'article.editor.presence.left' });
  });
}

export default registerRoutes;
