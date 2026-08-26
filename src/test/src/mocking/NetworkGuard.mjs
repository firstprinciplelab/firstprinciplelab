'use strict';

import { createRequire } from 'node:module';
import { isIP } from 'node:net';

const require = createRequire(import.meta.url);
const net = require('node:net');
const http = require('node:http');
const https = require('node:https');
const dgram = require('node:dgram');

function hostFrom(args) {
  const first = args[0];
  if (first instanceof URL) return first.hostname;
  if (typeof first === 'object' && first) return first.hostname || first.host || 'localhost';
  if (typeof first === 'string' && /^(?:https?|wss?):/i.test(first)) {
    try { return new URL(first).hostname; } catch {}
  }
  if (typeof args[1] === 'string') return args[1];
  return 'localhost';
}

function udpHostFrom(args) {
  for (let index = args.length - 1; index >= 0; index -= 1) {
    const value = args[index];
    if (typeof value !== 'string') continue;
    if (/^\d+$/.test(value)) continue;
    return value;
  }
  return 'localhost';
}

function isLoopback(host) {
  const value = String(host || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/^::ffff:/, '');
  return value === 'localhost' || value === '::1' || value.startsWith('127.') ||
    (isIP(value) === 6 && value === '0:0:0:0:0:0:0:1');
}

export class NetworkGuard {
  constructor({ allowLoopback = true, allow = [] } = {}) {
    this.allowLoopback = allowLoopback !== false;
    this.allow = new Set((Array.isArray(allow) ? allow : [allow]).filter(Boolean).map((value) => String(value).toLowerCase()));
    this.restores = [];
    this.installed = false;
  }

  permits(host) {
    const normalized = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
    return (this.allowLoopback && isLoopback(normalized)) || this.allow.has(normalized);
  }

  install() {
    if (this.installed) return this;
    this.installed = true;

    const wrap = (original, label) => {
      const guard = this;
      return function guardedNetwork(...args) {
        const host = hostFrom(args);
        if (!guard.permits(host)) {
          const error = new Error(`Real network access blocked by RawNode Test: ${label} ${host}`);
          error.code = 'RNT_REAL_NETWORK_BLOCKED';
          error.host = host;
          error.operation = label;
          throw error;
        }
        return Reflect.apply(original, this, args);
      };
    };

    const patch = (object, key, label) => {
      const original = object[key];
      object[key] = wrap(original, label);
      this.restores.push(() => { object[key] = original; });
    };

    patch(net, 'connect', 'net.connect');
    patch(net, 'createConnection', 'net.createConnection');
    patch(http, 'request', 'http.request');
    patch(http, 'get', 'http.get');
    patch(https, 'request', 'https.request');
    patch(https, 'get', 'https.get');

    const originalCreateSocket = dgram.createSocket;
    const guard = this;
    dgram.createSocket = function guardedCreateSocket(...args) {
      const socket = Reflect.apply(originalCreateSocket, this, args);
      const originalSend = socket.send;
      socket.send = function guardedSend(...sendArgs) {
        const host = udpHostFrom(sendArgs);
        if (!guard.permits(host)) {
          const error = new Error(`Real UDP network access blocked by RawNode Test: ${host}`);
          error.code = 'RNT_REAL_NETWORK_BLOCKED';
          error.host = host;
          error.operation = 'dgram.send';
          throw error;
        }
        return Reflect.apply(originalSend, this, sendArgs);
      };
      return socket;
    };
    this.restores.push(() => { dgram.createSocket = originalCreateSocket; });
    return this;
  }

  restore() {
    for (const restore of this.restores.splice(0).reverse()) {
      try { restore(); } catch {}
    }
    this.installed = false;
  }

  dispose() { this.restore(); }
}
