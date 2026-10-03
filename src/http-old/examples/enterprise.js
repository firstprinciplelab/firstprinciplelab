'use strict';

import rawnodeHttp, { accessLog, cors, hostPolicy, requestLimits } from '../src/index.js';

const app = rawnodeHttp({
  profile: 'enterprise',
  server: {
    timeouts: { handlerTimeout: 10_000 },
    limits: { maxActiveRequests: 10_000 },
  },
});

app.use(accessLog({ logger: console, slowMs: 250 }));
app.use(hostPolicy({ allow: ['127.0.0.1', 'localhost', '*.example.test'] }));
app.use(requestLimits({ maxRequestTargetBytes: 16 * 1024, maxHeaders: 100 }));
app.use(cors({ origins: ['https://app.example.test'], credentials: true }));
app.use(rawnodeHttp.json({ limit: '1mb', compressedLimit: '512kb' }));

app.get('/health', (_req, res) => res.json(app.health())).name('health');
app.get('/metrics', (_req, res) => res.type('text/plain').send(app.metrics('prometheus'))).name('metrics');

app.group({ prefix: '/api', name: 'api.', domain: '{tenant}.example.test' }, () => {
  app.get('/users/:id', (req, res) => res.json({
    tenant: req.domainParams.tenant,
    id: req.params.id,
    requestId: req.id,
  })).whereUuid('id').name('users.show').timeout('2s');
});

app.manageSignals({ signals: ['SIGTERM', 'SIGINT'], timeoutMs: 30_000, setExitCode: true });
await app.start({ port: Number(process.env.PORT || 3000), host: process.env.HOST || '127.0.0.1' });
