'use strict';
// app/Http/Controllers/ChatPageController.js
export default class ChatPageController {
  async index(request, response) {
    const app = request.app;
    const chat = app.resolve('chat.service');
    const config = resolveConfig(app);
    const currentUser = request.user
      ? {
          id: String(request.user.id || request.user._id),
          displayName: String(request.user.displayName || request.user.name || request.user.email || 'Member'),
          guest: false,
        }
      : null;

    let rooms = [];
    try {
      rooms = await chat.listRooms({ limit: config.messages?.historyLimit || 50 }, currentUser);
    } catch (error) {
      safeResolve(app, 'logger', console)?.warn?.('[ChatPageController] Initial room list unavailable.', {
        code: error?.code || null,
        message: error?.message || String(error),
      });
    }

    return await response.render('chat.index', {
      title: 'RawNode Chat',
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
      },
    });
  }

  async protocol(request, response) {
    const manager = safeResolve(request.app, 'routes.manager');
    const routes = manager?.list?.({ protocol: 'ws' }) || [];
    const chatRoutes = routes
      .filter((route) => (route.matcher?.namespace || route.namespace) === '/chat')
      .map((route) => ({
        name: route.name || null,
        kind: route.kind,
        namespace: route.matcher?.namespace || route.namespace || '/chat',
        event: route.matcher?.event || route.event || null,
        direction: route.direction || null,
        ack: route.ack || null,
        maxPayloadBytes: route.maxPayloadBytes || null,
      }));

    return response.json({
      ok: true,
      protocol: 'ws',
      path: resolveConfig(request.app).websocket?.path || '/realtime',
      namespace: '/chat',
      routes: chatRoutes,
      fingerprint: manager?.fingerprint?.() || null,
    });
  }
}

function resolveConfig(app) {
  const config = safeResolve(app, 'config');
  try { return config?.get?.('chat') || config?.chat || {}; } catch { return {}; }
}

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}
