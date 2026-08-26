'use strict';

export function assertProviderContract(provider) {
  if (!provider || typeof provider.name !== 'string' || typeof provider.send !== 'function') throw new TypeError('Phone provider must expose name and async send(message, context)');
  return provider;
}
export function assertTransportContract(transport) {
  if (!transport || typeof transport.request !== 'function') throw new TypeError('Phone transport must expose request(options)');
  return transport;
}
export function assertQueueStoreContract(store) {
  for (const method of ['enqueue', 'claim', 'ack', 'fail']) if (typeof store?.[method] !== 'function') throw new TypeError(`Phone queue store must expose ${method}()`);
  return store;
}
export function assertIdempotencyStoreContract(store) {
  for (const method of ['get', 'set']) if (typeof store?.[method] !== 'function') throw new TypeError(`Phone idempotency store must expose ${method}()`);
  return store;
}
