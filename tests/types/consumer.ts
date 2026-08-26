import Routes, {
  ProtocolRouteManager,
  ProtocolRouteServiceProvider,
  Ws,
  Tcp,
  Udp,
  type WebSocketRequest,
} from '#routes';

const manager = new ProtocolRouteManager({ protocols: { ws: true, tcp: true, udp: true } });
manager.ws.event<{ text: string }>('chat:send', async (request: WebSocketRequest<{ text: string }>) => ({ text: request.payload.text })).ack('required');
manager.tcp.get('/users/:id', async (request) => ({ id: request.params.id })).name('tcp.users.show');
manager.udp.route('ping', async () => ({ pong: true })).reliability('reliable').response('required');
const all = [Routes.Ws, Ws, Tcp, Udp, ProtocolRouteServiceProvider];
void all;
