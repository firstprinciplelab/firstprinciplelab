import {
  LiveComponent,
  LiveRuntime,
  LiveProtocolRouter,
  LiveOperationLedger,
  LiveActionScheduler,
  LiveResumeRegistry,
  action,
  form,
  LIVE_PROTOCOL_VERSION,
} from '#live';
import {
  LiveBrowserControlPlane,
  LiveRequestBundler,
  LIVE_OFFLINE_POLICY,
  RAWNODE_LIVE_BROWSER_VERSION,
} from '#rawnode-live/browser';
import {
  LIVE_CLIENT_PROTOCOL_VERSION,
  createOperationId,
} from '#rawnode-live-protocol';

class TypedCounter extends LiveComponent {
  static key = 'typed-counter';
  static explicitActions = true;
  static actions = {
    increment: action().auth().can('counter.update').rateLimit('60/minute'),
  };

  increment(): void {}
}

const runtime = new LiveRuntime({} as unknown, {
  secret: 'type-consumer-only',
  explicitActions: true,
});
runtime.register('typed-counter', TypedCounter);
const router = new LiveProtocolRouter(runtime);
const ledger = new LiveOperationLedger({ maxEntries: 128 });
const scheduler = new LiveActionScheduler({ maxConcurrent: 4 });
const resume = new LiveResumeRegistry({ secret: 'type-consumer-resume' });
const browser = new LiveBrowserControlPlane();
const bundler = new LiveRequestBundler();
const profile = form({ name: '' }).rules({ name: ['required'] });

void router;
void ledger;
void scheduler;
void resume;
void browser;
void bundler;
void profile;
void LIVE_OFFLINE_POLICY;
void createOperationId('typed');

const protocolVersion: 3 = LIVE_PROTOCOL_VERSION;
const clientProtocolVersion: 3 = LIVE_CLIENT_PROTOCOL_VERSION;
const browserVersion: '4.0.0' = RAWNODE_LIVE_BROWSER_VERSION;
void protocolVersion;
void clientProtocolVersion;
void browserVersion;
