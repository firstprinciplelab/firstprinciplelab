import {
  RawSocketClient,
  ClientWsRouter,
  defineClientWsRoutes,
  type ClientWsRouteManifest,
} from '../../types/ws/client-routing.js';

const routes = defineClientWsRoutes((Ws: ClientWsRouter) => {
  Ws.namespace('/chat', { name: 'ws.chat.' }, () => {
    Ws.event('message:new', (_request, _response) => undefined)
      .name('message.new');
  });
});

const manifest: ClientWsRouteManifest = {
  schemaVersion: 1,
  protocol: 'ws',
  fingerprint: null,
  routes: [
    {
      name: 'ws.chat.message.send',
      direction: 'client-to-server',
      namespace: '/chat',
      event: 'message:send',
      ack: { mode: 'required', timeoutMs: 5_000 },
      maxPayloadBytes: 65_536,
      timeoutMs: null,
      parameters: [],
      metadata: {},
    },
  ],
};

const socket = new RawSocketClient('/realtime', {
  autoConnect: false,
  namespace: '/chat',
  routes,
  routeManifest: manifest,
});

socket.useRoutes(routes, { manifest });
const operation = socket.route('ws.chat.message.send');
const response: Promise<{ accepted: boolean }> = operation.request({ text: 'hello' });
void response;

socket.on('message:new', (payload) => {
  void payload;
});

socket.emit('legacy:event', { preserved: true });
socket.emitWithAck('legacy:request', { preserved: true });
socket.routeHealth();
socket.routeSnapshot();
socket.destroy();
