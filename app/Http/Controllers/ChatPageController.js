'use strict';

import { resolveHttpChatUser } from '#app-ws/Support/ChatAuthenticatedUser.js';

export default class ChatPageController {
  async index(request, response) {
    const app = request.app;
    const chat = app.resolve('chat.service');
    const config = resolveConfig(app);
    const currentUser = await resolveHttpChatUser(app, request, response);
    let rooms = [];
    try {
      rooms = await chat.listRooms({ limit: config.messages?.historyLimit || 50 }, currentUser);
    } catch (error) {
      safeResolve(app, 'logger', console)?.warn?.('[ChatPageController] Initial room list unavailable.', {
        code: error?.code || null,
        message: error?.message || String(error),
      });
    }

    const protocol = safeResolve(app, 'chat.protocol', null)?.manifest?.() || null;
    const health = safeResolve(app, 'chat.health', null)?.() || null;
    const ticket = safeResolve(app, 'chat.connectionTicket', null)?.issue?.({
      userId: currentUser?.id || null,
      guest: !currentUser,
      namespace: config.websocket?.namespace || '/chat',
    }) || null;

    return await response.render('chat.index', {
      title: 'RawNode Chat Enterprise Foundation',
      lang: 'en',
      chat: {
        httpPath: config.path || '/chat',
        websocketPath: config.websocket?.path || '/realtime',
        namespace: config.websocket?.namespace || '/chat',
        defaultRoom: config.rooms?.default || 'general',
        currentUser,
        initialRooms: rooms,
        historyLimit: config.messages?.historyLimit || 50,
        maximumMessageBytes: config.messages?.maximumBytes || 5_000,
        diagnostics: config.diagnostics?.enabled === true,
        production: config.production === true,
        profile: config.profile || 'compat',
        assetVersion: config.assetVersion || '3',
        connectionTicket: ticket,
        protocol: protocol
          ? {
              version: protocol.protocolVersion,
              fingerprint: protocol.fingerprint,
              strictFingerprint: config.protocol?.requireFingerprint === true,
              features: protocol.features,
            }
          : null,
        browser: {
          durableOutbox: config.browser?.durableOutbox === true,
          outboxKey: config.browser?.outboxKey,
          maximumItems: config.browser?.maximumItems,
          maximumBytes: config.browser?.maximumBytes,
          retentionMs: config.browser?.retentionMs,
          maximumAttempts: config.browser?.maximumAttempts,
          leaseMs: config.browser?.leaseMs,
          gapRecovery: config.browser?.gapRecovery === true,
        },
        health: health
          ? { ready: health.ready, state: health.state, profile: health.profile }
          : null,
      },
    });
  }

  async protocol(request, response) {
    const app = request.app;
    const protocol = safeResolve(app, 'chat.protocol', null);
    const health = safeResolve(app, 'chat.health', null)?.() || null;
    return response.json({
      ok: health?.ok !== false,
      ready: health?.ready === true,
      manifest: protocol?.manifest?.() || null,
      verification: protocol?.verify?.() || null,
      health,
      at: Date.now(),
    });
  }

  async health(request, response) {
    const health = safeResolve(request.app, 'chat.health', null)?.() || { ok: false, ready: false, state: 'unavailable' };
    return response.status(health.ready ? 200 : 503).json(health);
  }

  async metrics(request, response) {
    const prometheus = safeResolve(request.app, 'chat.prometheus', null);
    const body = typeof prometheus === 'function' ? prometheus('rawnode_chat') : '';
    return response.status(body ? 200 : 503).type('text/plain').send(body || '# RawNode Chat metrics unavailable\n');
  }
}

function resolveConfig(app) {
  const config = safeResolve(app, 'config');
  try { return config?.get?.('chat') || config?.chat || {}; } catch { return {}; }
}
function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}
