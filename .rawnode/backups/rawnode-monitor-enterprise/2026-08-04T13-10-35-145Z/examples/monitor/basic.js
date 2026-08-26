'use strict';

export default function registerMonitorExample(app) {
  const monitor = app.monitor();
  const requests = monitor.metrics.counter('example_requests_total');
  const duration = monitor.metrics.histogram('example_request_duration_seconds');

  app.resolve('router').get('/monitor-example', async (req, res) => {
    const stop = duration.start?.({ route: '/monitor-example' });
    return await monitor.trace('example.request', { attributes: { 'http.route': '/monitor-example' } }, async () => {
      requests.inc({ status: '200' });
      stop?.();
      return res.json({ ok: true, traceId: req.traceId || null });
    });
  });
}
