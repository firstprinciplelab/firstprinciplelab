'use strict';

const EXPECTED_WS_ROUTES = Object.freeze([
  'ws.smoke.connected',
  'ws.smoke.echo',
  'ws.smoke.server',
  'ws.smoke.reply',
  'ws.smoke.error',
  'ws.smoke.disconnected',
]);

export default class RealtimeSmokePageController {
  async index(request, response) {
    const production =
      String(
        process.env.APP_ENV ||
        process.env.NODE_ENV ||
        '',
      ).toLowerCase() === 'production';

    return await response.render(
      'realtime.smoke',
      {
        title:
          'RawNode WebSocket Routing Smoke Test',

        smoke: {
          path:
            process.env.WS_PATH ||
            '/realtime',

          namespace:
            '/chat',

          route:
            'ws.smoke.echo',

          diagnosticsUrl:
            '/realtime-smoke/diagnostics',

          token:
            production
              ? null
              : (
                process.env.WS_DEMO_TOKEN ||
                'dev-token'
              ),

          assetVersion:
            process.env.REALTIME_SMOKE_ASSET_VERSION ||
            '2',
        },
      },
    );
  }

  async diagnostics(request, response) {
    const app = request.app;
    const routeManager = safeResolve(
      app,
      'routes.manager',
    );
    const ws = safeResolve(
      app,
      'ws',
    );
    const unifiedApp = safeResolve(
      app,
      'unified.app',
    );

    const routes = normalizeRoutes(
      routeManager?.list?.({
        protocol: 'ws',
      }),
    );

    const routeNames = routes
      .map((route) => route?.name)
      .filter(Boolean);

    const missingRoutes = EXPECTED_WS_ROUTES
      .filter((name) => !routeNames.includes(name));

    const routeRuntime =
      routeManager?.runtimes?.ws ||
      routeManager?.ws?.runtime ||
      null;

    const unifiedRuntime =
      unifiedApp?.ws ||
      null;

    const wsEngine = unwrapWs(ws);
    const routeEngine = unwrapWs(routeRuntime);
    const unifiedEngine = unwrapWs(unifiedRuntime);
    const namespaces = namespaceSnapshot(wsEngine);
    const chatNamespace = namespaces.find(
      (entry) => entry.name === '/chat',
    ) || null;

    const routeHealth =
      routeManager?.health?.() ||
      null;

    const runtimeChecks = {
      routeRuntimeResolved:
        routeRuntime != null,

      routeRuntimeSameAsWsBinding:
        routeRuntime === ws,

      routeEngineSameAsWsEngine:
        routeEngine != null &&
        routeEngine === wsEngine,

      unifiedRuntimeResolved:
        unifiedRuntime != null,

      unifiedRuntimeSameAsWsBinding:
        unifiedRuntime == null
          ? null
          : unifiedRuntime === ws,

      unifiedEngineSameAsWsEngine:
        unifiedEngine == null
          ? null
          : unifiedEngine === wsEngine,
    };

    const ok =
      missingRoutes.length === 0 &&
      routeHealth?.protocols?.ws?.attached === true &&
      runtimeChecks.routeEngineSameAsWsEngine === true &&
      runtimeChecks.unifiedEngineSameAsWsEngine !== false &&
      chatNamespace?.connectionListeners > 0;

    return response
      .status(ok ? 200 : 503)
      .json({
        ok,
        expectedRoutes:
          EXPECTED_WS_ROUTES,
        routeNames,
        missingRoutes,
        routeHealth,
        runtimeChecks,
        namespaces,
        configuration: {
          websocketPath:
            process.env.WS_PATH ||
            '/realtime',
          namespaceQueryKey:
            process.env.WS_NAMESPACE_QUERY_KEY ||
            'nsp',
          allowedNamespaces:
            csv(
              process.env.WS_ALLOWED_NAMESPACES,
            ),
          reuseUnifiedWebSocketRuntime:
            process.env.UNIFIED_REUSE_WS_RUNTIME !==
            'false',
          ackNoListener:
            process.env.WS_ACK_NO_LISTENER ===
            'true',
          routeFile:
            process.env.ROUTES_WS_FILE ||
            'routes/ws.js',
        },
        checkedAt:
          new Date().toISOString(),
      });
  }
}

function safeResolve(app, key) {
  try {
    return app?.resolve?.(key) ??
      app?.container?.resolve?.(key) ??
      null;
  } catch {
    return null;
  }
}

function normalizeRoutes(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.routes)) return value.routes;
  return [];
}

function unwrapWs(value) {
  if (!value) return null;
  return value.io || value.engine || value;
}

function namespaceSnapshot(engine) {
  const map = engine?._namespaces;
  if (!(map instanceof Map)) return [];

  return Array.from(
    map.entries(),
    ([name, namespace]) => ({
      name,
      sockets:
        Number(namespace?.sockets?.size) ||
        0,
      connectionListeners:
        Number(
          namespace?._emitter
            ?.listenerCount?.('connection'),
        ) || 0,
      errorListeners:
        Number(
          namespace?._emitter
            ?.listenerCount?.('error'),
        ) || 0,
    }),
  );
}

function csv(value) {
  if (value == null || value === '') return [];
  return String(value)
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}
