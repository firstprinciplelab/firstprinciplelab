'use strict';

import { createHmac } from 'node:crypto';
import { Buffer } from 'node:buffer';

export class MemoryCache {
  constructor() { this.map = new Map(); }
  async get(key) {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (entry.expires && entry.expires <= Date.now()) { this.map.delete(key); return null; }
    return entry.value;
  }
  async set(key, value, ttl) {
    this.map.set(key, { value, expires: Number.isFinite(ttl) && ttl > 0 ? Date.now() + ttl * 1000 : 0 });
    return true;
  }
  async add(key, value, ttl) {
    if (await this.get(key) != null) return false;
    await this.set(key, value, ttl);
    return true;
  }
}

export function forgeHmacToken(header, payload, secret) {
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const input = `${encodedHeader}.${encodedPayload}`;
  const signature = createHmac('sha256', secret).update(input).digest('base64url');
  return `${input}.${signature}`;
}

export function rawToken(headerJson, payloadJson, signature = Buffer.from('signature').toString('base64url')) {
  return `${Buffer.from(headerJson).toString('base64url')}.${Buffer.from(payloadJson).toString('base64url')}.${signature}`;
}

export function responseJson(body, options = {}) {
  return new Response(JSON.stringify(body), {
    status: options.status || 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'max-age=60', ...(options.headers || {}) },
  });
}
