'use strict';

// app/Http/Controllers/ChatPageController.js

export default class ChatPageController {
  async index(request, response) {
    const app = request.app;
    const config = resolveConfig(app);
    const health = resolveHealth(app);
    const currentUser = request.user
      ? {
        id: String(request.user.id || request.user._id),
        displayName: String(
          request.user.displayName ||
          request.user.name ||
          request.user.email ||
          'Member',
        ),
        guest: false,
      }
      : null;

    let rooms = [];
    let pageError = health.lastError || null;

    try {
      const chat = safeResolve(app, 'chat.service', null);
      if (chat && health.ready) {
        rooms = await chat.listRooms(
          { limit: config.messages?.historyLimit || 50 },
          currentUser,
        );
      }
    } catch (error) {
      pageError = safeError(error);
      safeResolve(app, 'logger', console)?.warn?.(
        '[ChatPageController] Initial room list unavailable.',
        pageError,
      );
    }

    const production = config.production === true;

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
        production,

        protocolVersion: config.protocol?.version || 2,
        readyTimeoutMs: config.protocol?.readyTimeoutMs || 15_000,
        assetVersion: config.protocol?.assetVersion || '2',

        allowGuests: config.identity?.allowGuests !== false,
        serverReady: health.ready === true,
        storageReady: health.storageReady === true,
        serverState: health.state || 'unknown',
        serverError: pageError && !production
          ? pageError
          : pageError
            ? {
              code: pageError.code || 'CHAT_UNAVAILABLE',
              message: 'Chat is temporarily unavailable.',
              retryable: true,
            }
            : null,

        browserQueue: {
          ...config.browserQueue,
        },

        // Compatibility with the earlier development-only handshake provider.
        token: production
          ? null
          : (process.env.WS_DEMO_TOKEN || null),
      },
    });
  }

  async protocol(request, response) {
    const app = request.app;
    const manager = safeResolve(app, 'routes.manager', null);
    const routes = manager?.list?.({ protocol: 'ws' }) || [];
    const routeHealthValue = safeResolve(app, 'routes.health', null);
    const routeHealth = typeof routeHealthValue === 'function'
      ? routeHealthValue()
      : routeHealthValue;

    return response.json({
      ok: resolveHealth(app).ready === true && routeHealth?.ready !== false,
      protocol: 'ws',
      namespace: '/chat',
      version: resolveConfig(app).protocol?.version || 2,
      chat: resolveHealth(app),
      routeHealth: routeHealth || null,
      routes: routes.filter((route) => route.namespace === '/chat'),
      at: new Date().toISOString(),
    });
  }
}

function resolveConfig(app) {
  try {
    const config = app?.resolve?.('config');
    return config?.get?.('chat') || config?.chat || {};
  } catch {
    return {};
  }
}

function resolveHealth(app) {
  try {
    const value = app?.resolve?.('chat.health');
    const health = typeof value === 'function' ? value() : value;
    return health || {
      ok: false,
      ready: false,
      storageReady: false,
      state: 'unavailable',
      lastError: {
        code: 'CHAT_PROVIDER_UNAVAILABLE',
        message: 'Chat provider is unavailable.',
      },
    };
  } catch (error) {
    return {
      ok: false,
      ready: false,
      storageReady: false,
      state: 'unavailable',
      lastError: safeError(error),
    };
  }
}

function safeResolve(app, key, fallback = null) {
  try {
    return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function safeError(error) {
  return {
    code: error?.code || 'CHAT_ERROR',
    status: Number(error?.status) || 500,
    message: error?.message || String(error),
    retryable: error?.retryable === true,
  };
}
