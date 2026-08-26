'use strict';
import { ClientHttpRouter } from '#routes/client/http/index.js';
import manifest from '../generated/http.routes.manifest.js';
export default function createStudioUsersClientApplication(options = {}) {
  const router = new ClientHttpRouter({
    baseUrl: options.baseUrl || '',
    fetch: options.fetch || globalThis.fetch,
    defaults: { credentials: 'same-origin', ...(options.defaults || {}) },
    manifest,
    strictManifest: true,
    middlewareTimeoutMs: 5_000,
  });
  router.mount(() => {}, { manifest, strictManifest: true });
  return Object.freeze({
    router,
    async create(data, { idempotencyKey, signal, headers = {} } = {}) {
      if (!idempotencyKey) throw new TypeError('idempotencyKey is required.');
      return router.route('api.studio.users.store')
        .idempotencyKey(idempotencyKey)
        .signal(signal)
        .request({ body: data }, { headers: { ...headers, 'idempotency-key': idempotencyKey } });
    },
    health: () => router.health(),
    close: () => router.close(),
  });
}
