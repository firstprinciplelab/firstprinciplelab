import Unified, {
  UnifiedServer,
  type UnifiedApplication,
  type UnifiedHealth,
  type UnifiedStartOptions,
} from 'rawnode/unified';

const app: UnifiedApplication = Unified({ profile: 'enterprise' });
app.get('/healthz', (_req: unknown, res: any) => res.json(app.health()));
app.ws.on('connection', () => {});
app.tcp.handle('echo', async (_socket: unknown, payload: unknown, ack?: (value: unknown) => unknown) => ack?.(payload));
app.udp.on('ping', (_request: unknown, response: any) => response.send('pong'));

const options: UnifiedStartOptions = {
  host: '127.0.0.1',
  port: 0,
  protocols: { http: true, websocket: true, tcp: true, udp: true },
  startup: { atomic: true, ephemeralPortRetries: 10 },
  classification: { ambiguous: 'reject', maxBytes: 64 },
};

const started: Promise<UnifiedServer> = app.start(options);
const health: UnifiedHealth = app.health();
void started;
void health;
void Unified.json({ limit: '64kb' });
