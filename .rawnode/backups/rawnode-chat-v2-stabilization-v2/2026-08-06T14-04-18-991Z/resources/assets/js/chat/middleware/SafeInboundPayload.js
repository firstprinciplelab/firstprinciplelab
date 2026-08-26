'use strict';

const BLOCKED = new Set(['__proto__', 'prototype', 'constructor']);

export default class SafeInboundPayload {
  async handle(request, _response, next) {
    inspect(request.payload, 0, new WeakSet());
    return await next();
  }
}

function inspect(value, depth, seen) {
  if (value == null || typeof value !== 'object') return;
  if (depth > 8) throw createError('CHAT_CLIENT_PAYLOAD_DEPTH', 'Incoming chat payload is too deeply nested.');
  if (seen.has(value)) throw createError('CHAT_CLIENT_PAYLOAD_CYCLE', 'Incoming chat payload contains a cycle.');
  seen.add(value);
  for (const key of Object.keys(value)) {
    if (BLOCKED.has(key)) throw createError('CHAT_CLIENT_PAYLOAD_KEY', 'Incoming chat payload contains an unsafe key.');
    inspect(value[key], depth + 1, seen);
  }
}

function createError(code, message) {
  return Object.assign(new Error(message), { code, expose: true });
}
