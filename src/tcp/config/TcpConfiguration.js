'use strict';

import { TcpConfigurationError } from '../errors/TcpError.js';
import { TCP_PROFILES } from './defaults.js';

const BLOCKED = new Set(['__proto__', 'prototype', 'constructor']);

function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }

export function deepMerge(base, override) {
  if (!isObject(base)) return override;
  const out = { ...base };
  if (!isObject(override)) return out;
  for (const [key, value] of Object.entries(override)) {
    if (BLOCKED.has(key) || value === undefined) continue;
    out[key] = isObject(value) && isObject(base[key]) ? deepMerge(base[key], value) : value;
  }
  return out;
}

function finite(name, value, { min = 0, allowZero = true } = {}) {
  if (!Number.isFinite(value) || value < min || (!allowZero && value === 0)) {
    throw new TcpConfigurationError(`Invalid TCP configuration value for ${name}: ${value}`, { meta: { name, value } });
  }
}

export function validateTcpConfiguration(config) {
  finite('server.backlog', config.server.backlog, { min: 1, allowZero: false });
  finite('server.socketTimeoutMs', config.server.socketTimeoutMs);
  finite('server.admissionTimeoutMs', config.server.admissionTimeoutMs);
  finite('flow.maxFrameSize', config.flow.maxFrameSize, { min: 1, allowZero: false });
  finite('flow.maxQueueBytesPerSocket', config.flow.maxQueueBytesPerSocket, { min: 1, allowZero: false });
  finite('flow.maxQueueItemsPerSocket', config.flow.maxQueueItemsPerSocket, { min: 1, allowZero: false });
  finite('flow.maxIngressBytesPerSocket', config.flow.maxIngressBytesPerSocket, { min: 1, allowZero: false });
  finite('flow.maxIngressFramesPerSocket', config.flow.maxIngressFramesPerSocket, { min: 1, allowZero: false });
  finite('compression.maxInputBytes', config.compression.maxInputBytes, { min: 1, allowZero: false });
  finite('compression.maxInflateBytes', config.compression.maxInflateBytes, { min: 1, allowZero: false });
  finite('compression.maxRatio', config.compression.maxRatio);
  finite('compression.ratioGraceBytes', config.compression.ratioGraceBytes);
  finite('protocol.maxEventNameLength', config.protocol.maxEventNameLength, { min: 1, allowZero: false });
  finite('protocol.maxPendingAcks', config.protocol.maxPendingAcks, { min: 1, allowZero: false });
  if (!['disconnect', 'drop-newest', 'drop-oldest'].includes(config.flow.overflow)) {
    throw new TcpConfigurationError(`Invalid flow.overflow policy: ${config.flow.overflow}`);
  }
  if (!['disconnect', 'drop'].includes(config.protocol.onViolation)) {
    throw new TcpConfigurationError(`Invalid protocol.onViolation policy: ${config.protocol.onViolation}`);
  }
  if (!['serial', 'parallel'].includes(config.protocol.handlerMode)) {
    throw new TcpConfigurationError(`Invalid protocol.handlerMode: ${config.protocol.handlerMode}`);
  }
  return config;
}

export class TcpConfiguration {
  constructor(options = {}) {
    const profileName = typeof options.profile === 'string' ? options.profile : 'compat';
    const profile = TCP_PROFILES[profileName];
    if (!profile) throw new TcpConfigurationError(`Unknown TCP profile: ${profileName}`);
    this.value = validateTcpConfiguration(deepMerge(profile, options));
  }

  get(path, fallback = undefined) {
    if (!path) return this.value;
    let current = this.value;
    for (const part of String(path).split('.')) {
      if (current == null || !Object.prototype.hasOwnProperty.call(current, part)) return fallback;
      current = current[part];
    }
    return current;
  }

  toJSON() { return structuredClone(this.value); }
}

export function normalizeTcpOptions(options = {}) { return new TcpConfiguration(options).value; }
