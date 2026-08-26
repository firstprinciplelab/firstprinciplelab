import { defineClientWsRoutes } from '#rawsocket-client';

const ack = Object.freeze({ mode: 'required', timeoutMs: 10_000 });

function lifecycleEvent(name, request) {
  window.dispatchEvent(new CustomEvent(name, {
    detail: request?.safe?.() || {
      event: request?.event,
      namespace: request?.namespace,
      socketId: request?.socketId,
    },
  }));
}

export const documentationStudioWsRoutes = defineClientWsRoutes((router) => {
  router.namespace('/editor', (ws) => {
    ws.connection((request) => lifecycleEvent('documentation-studio:socket-connected', request))
      .name('documentation.editor.client.connected');
    ws.disconnect((request) => lifecycleEvent('documentation-studio:socket-disconnected', request))
      .name('documentation.editor.client.disconnected');
    ws.error((request) => lifecycleEvent('documentation-studio:socket-error', request))
      .name('documentation.editor.client.error');

    ws.command('editor:join', {
      name: 'documentation.editor.join',
      ack,
      timeoutMs: 10_000,
      maxPayloadBytes: 128 * 1024,
    });
    ws.command('editor:leave', {
      name: 'documentation.editor.leave',
      ack,
      timeoutMs: 5_000,
      maxPayloadBytes: 32 * 1024,
    });
    ws.command('editor:sync', {
      name: 'documentation.editor.sync',
      ack,
      timeoutMs: 10_000,
      maxPayloadBytes: 64 * 1024,
    });
    ws.command('editor:transact', {
      name: 'documentation.editor.transact',
      ack,
      timeoutMs: 10_000,
      maxPayloadBytes: 512 * 1024,
    });
    ws.command('editor:presence', {
      name: 'documentation.editor.presence',
      ack,
      timeoutMs: 5_000,
      maxPayloadBytes: 32 * 1024,
    });
    ws.command('editor:comment', {
      name: 'documentation.editor.comment',
      ack,
      timeoutMs: 10_000,
      maxPayloadBytes: 128 * 1024,
    });
  });
}, { name: 'documentation-studio-routes' });

export default documentationStudioWsRoutes;
