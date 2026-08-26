'use strict';
// app/Websocket/Middleware/ObserveChatRoute.js
export default class ObserveChatRoute {
  static protocols = ['ws'];
    static dependencies = ['app'];

  constructor(app = null) {
    this.app = app;
  }

  async handle(context, next) {
    const startedAt = performance.now();
    const route = context.route;

    try {
      return await next();
    } catch (error) {
      const metrics = safeResolve(this.app, 'chat.metrics');
      const logger = safeResolve(this.app, 'logger', console);
   

            const cause =
        deepestCause(
          error,
        );

      const code =
        String(
          cause?.code ||
          error?.code ||
          'CHAT_ROUTE_ERROR',
        );

      const event =
        route?.eventValue ||
        route?.matcher?.event ||
        null;

      metrics?.increment?.('routeErrors');
      metrics?.error?.(error);

      if (
        code === 'ROUTE_VALIDATION_FAILED' ||
        code === 'WS_ROUTE_PAYLOAD_TOO_LARGE' ||
        code === 'CHAT_INVALID_PAYLOAD' ||
        code === 'CHAT_MESSAGE_REQUIRED' ||
        code === 'CHAT_MESSAGE_TOO_LONG' ||
        code === 'CHAT_ROOM_INVALID' ||
        code === 'CHAT_IDENTITY_INVALID'
      ) {
        metrics?.increment?.('validationFailures');
      }

      if (code === 'CHAT_RATE_LIMITED') {
        metrics?.increment?.('rateLimitRejections');
      }

      if (event === 'message:send') {
        metrics?.increment?.('messagesRejected');
      }

      logger?.warn?.('[Chat] WebSocket route failed.', {
        route: route?.nameOrSignature || null,
        event,
        code,
        status: Number(error?.status) || null,
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
        socketId: context.request?.socket?.id || null,
    
              userId:
          context.request?.user?.id ||
          null,

        cause: {
          name:
            cause?.name ||
            null,

          code:
            cause?.code ||
            null,

          message:
            cause?.message ||
            null,
        },
      });

      throw error;
    }
  }
}

function deepestCause(
  error,
) {
  let current =
    error;

  const seen =
    new Set();

  while (
    current?.cause &&
    !seen.has(current.cause)
  ) {
    seen.add(current);
    current = current.cause;
  }

  return current ||
    error;
}

function safeResolve(app, key, fallback = null) {
  try {
    return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback;
  } catch {
    return fallback;
  }
}
