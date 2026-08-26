import RouteServerServiceProvider, {
  RouteServiceProvider,
  RouteServerProviderError,
  type RouteProviderHealth,
  type RouteProviderState,
} from '../../types/routes/provider.js';

const state: RouteProviderState = 'ready';
const health: RouteProviderHealth = {
  ok: true,
  ready: true,
  live: true,
  state,
  providerState: state,
  providerId: 'rawnode.routes.server',
  providerVersion: '3.0.0-enterprise',
  enabled: true,
  required: true,
  production: true,
  routes: 4,
  active: 0,
  fingerprint: null,
  checkedAt: Date.now(),
};

void health;
void RouteServiceProvider;
void RouteServerProviderError;
void RouteServerServiceProvider;
