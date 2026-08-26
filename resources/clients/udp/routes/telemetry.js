'use strict';

export function registerTelemetryClientRoutes(router, { controller = null } = {}) {
  router.command('telemetry.ingest', {
    name: 'telemetry.ingest',
    reliability: 'reliable',
    response: 'required',
    correlation: 'required',
    replay: 'reject',
    timeoutMs: 10_000,
    maxPayloadBytes: 64 * 1_024,
    maxResponseBytes: 8 * 1_024,
    idempotency: Object.freeze({ enabled: true, key: 'operationId', ttlMs: 86_400_000 }),
  });

  router.message('telemetry.configuration.changed', controller
    ? [controller, 'configurationChanged']
    : async () => undefined,
  )
    .name('telemetry.configuration.changed')
    .reliability('reliable')
    .response('none')
    .correlation('preserve')
    .maxPayload(64 * 1_024);

  return router;
}

export default registerTelemetryClientRoutes;
