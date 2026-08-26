'use strict';

import Ws from '#routes-ws';
import {
  createProtocolEnvelope,
  registerEditorRealtimeRoutes,
} from '../app/Editor/EnterpriseSource.js';
import { runInEditorScope } from '../app/Services/EditorScope.js';

function connectionId(context) {
  return context?.connection?.id || context?.socket?.id || context?.clientId || null;
}

function documentIdFrom(payload, fallback = null) {
  return payload?.documentId || payload?.payload?.documentId || fallback;
}

export function registerDocumentationEditorRealtime(app) {
  const gateway = app.resolve('documentation.editor.enterprise').gateway;
  const connectionDocuments = new Map();

  const scopedGateway = new Proxy(gateway, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (typeof value !== 'function') return value;

      return async (payload, context = {}) => {
        const id = connectionId(context);
        const knownDocumentId = id ? connectionDocuments.get(id) : null;
        const documentId = documentIdFrom(payload, knownDocumentId);
        const scope = {
          tenantId: context.tenant?.id || context.tenantId,
          workspaceId: context.workspace?.id || context.workspaceId,
          actor: context.user || context.actor,
          requestId: payload?.requestId,
          transport: 'ws',
        };

        return runInEditorScope(scope, async () => {
          const originalBroadcast = context.broadcast?.bind(context);
          const nextContext = {
            ...context,
            actor: scope.actor,
            tenantId: scope.tenantId,
            workspaceId: scope.workspaceId,
            broadcast: originalBroadcast
              ? async (room, event, message, options) => {
                  if (event !== 'editor:presence') return originalBroadcast(room, event, message, options);
                  const docId = message?.documentId || documentId;
                  const enriched = {
                    ...message,
                    payload: {
                      ...(message?.payload || {}),
                      event: message?.payload?.event || 'updated',
                      members: docId ? target.presence?.list?.(docId) || [] : [],
                    },
                  };
                  return originalBroadcast(room, event, enriched, options);
                }
              : undefined,
          };

          if (property === 'join') {
            const result = await value.call(target, payload, nextContext);
            if (id && documentId) connectionDocuments.set(id, documentId);
            const members = target.presence?.list?.(documentId) || [];
            const enriched = {
              ...result,
              payload: { ...(result?.payload || {}), members },
            };
            const member = result?.payload?.member || null;
            if (member && originalBroadcast) {
              await originalBroadcast(
                `editor:${documentId}`,
                'editor:presence',
                createProtocolEnvelope('editor:presence', {
                  event: 'joined',
                  member,
                  members,
                }, { requestId: payload?.requestId, documentId }),
                { except: id },
              );
            }
            return enriched;
          }

          if (property === 'leave' || property === 'disconnected') {
            const activeDocumentId = documentId || knownDocumentId;
            const member = target.presence?.list?.(activeDocumentId)
              ?.find((entry) => entry.connectionId === id) || null;
            const result = await value.call(target, payload, nextContext);
            if (id) connectionDocuments.delete(id);
            if (activeDocumentId && originalBroadcast) {
              const members = target.presence?.list?.(activeDocumentId) || [];
              await originalBroadcast(
                `editor:${activeDocumentId}`,
                'editor:presence',
                createProtocolEnvelope('editor:presence', {
                  event: 'left',
                  member,
                  members,
                }, { requestId: payload?.requestId, documentId: activeDocumentId }),
              );
            }
            return result;
          }

          return value.call(target, payload, nextContext);
        });
      };
    },
  });

  return registerEditorRealtimeRoutes(Ws, scopedGateway, {
    namespace: '/editor',
    namePrefix: 'documentation.editor.',
  });
}

export default registerDocumentationEditorRealtime;
