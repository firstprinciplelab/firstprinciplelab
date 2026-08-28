'use strict';
// src/redis/topology/Endpoint.js
import { RedisTopologyError } from '../public/errors.js';

function text(value) {
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  return value == null ? '' : String(value);
}

export function parseRedisAddress(input, defaultPort = 6379) {
  if (!input) throw new RedisTopologyError('Redis endpoint is empty.', { code: 'REDIS_ENDPOINT_INVALID' });
  if (typeof input === 'object' && !Buffer.isBuffer(input)) {
    const host = text(input.host || input.hostname || input.ip || input.address);
    const port = Number(input.port ?? defaultPort);
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new RedisTopologyError('Redis endpoint object is invalid.', { code: 'REDIS_ENDPOINT_INVALID', details: input });
    }
    return { host, port };
  }

  let value = text(input).trim();
  if (!value) throw new RedisTopologyError('Redis endpoint is empty.', { code: 'REDIS_ENDPOINT_INVALID' });

  // Redis redirections may append an announced node id: host:port@bus-port.
  const at = value.indexOf('@');
  if (at !== -1) value = value.slice(0, at);

  if (value.startsWith('[')) {
    const match = /^\[([^\]]+)\](?::(\d+))?$/.exec(value);
    if (!match) throw new RedisTopologyError(`Invalid bracketed Redis endpoint: ${value}`, { code: 'REDIS_ENDPOINT_INVALID' });
    const port = Number(match[2] || defaultPort);
    return { host: match[1], port };
  }

  const lastColon = value.lastIndexOf(':');
  if (lastColon === -1) return { host: value, port: defaultPort };
  const possiblePort = value.slice(lastColon + 1);
  if (!/^\d+$/.test(possiblePort)) return { host: value, port: defaultPort };
  const port = Number(possiblePort);
  const host = value.slice(0, lastColon);
  if (!host || port < 1 || port > 65535) {
    throw new RedisTopologyError(`Invalid Redis endpoint: ${value}`, { code: 'REDIS_ENDPOINT_INVALID' });
  }
  return { host, port };
}

export function endpointId(endpoint) {
  const { host, port } = parseRedisAddress(endpoint);
  const printable = host.includes(':') ? `[${host}]` : host;
  return `${printable}:${port}`;
}

export function mapEndpoint(endpoint, mapper, context = {}) {
  const normalized = parseRedisAddress(endpoint);
  if (typeof mapper !== 'function') return normalized;
  const mapped = mapper({ ...normalized, ...context });
  return mapped ? parseRedisAddress(mapped, normalized.port) : normalized;
}

export function parseRedirection(message) {
  const match = /(?:^|\s)(MOVED|ASK)\s+(\d+)\s+([^\s]+)/i.exec(text(message));
  if (!match) return null;
  return {
    type: match[1].toUpperCase(),
    slot: Number(match[2]),
    endpoint: parseRedisAddress(match[3]),
    rawEndpoint: match[3],
  };
}

export function textValue(value) { return text(value); }
