'use strict';

import { createHash } from 'node:crypto';
import { resolveSupportCompatibilityProfile } from '../compatibility/CompatibilityProfile.js';
import { boundedInteger, bool, deepFreeze, deepMerge, isPlainObject, stableStringify, text } from '../safe.js';
import { SupportConfigurationError } from '../errors/SupportError.js';

const TOP_LEVEL = new Set(['enabled', 'profile', 'environment', 'failFast', 'bootSummary', 'compatibility', 'compatibilityOverrides', 'facade', 'pipeline', 'legacy', 'observability']);

export class SupportConfiguration {
  constructor(input = {}) {
    const source = isPlainObject(input) ? input : {};
    const profileName = source.profile || source.compatibility || 'compat';
    this.profile = resolveSupportCompatibilityProfile(profileName, source.compatibilityOverrides || {});
    this.values = deepFreeze({
      enabled: bool(source.enabled, true),
      profile: this.profile.name,
      environment: text(source.environment, process.env.APP_ENV || process.env.NODE_ENV || 'development'),
      failFast: bool(source.failFast, this.profile.name === 'production' || this.profile.name === 'strict'),
      bootSummary: bool(source.bootSummary, false),
      facade: {
        maxFacades: boundedInteger(source.facade?.maxFacades, 1_024, 1, 100_000),
        diagnostics: bool(source.facade?.diagnostics, true),
        methodCache: bool(source.facade?.methodCache, true),
      },
      pipeline: {
        maxDepth: boundedInteger(source.pipeline?.maxDepth, this.profile.pipeline.maxDepth, 1, 10_000),
        timeoutMs: boundedInteger(source.pipeline?.timeoutMs, this.profile.pipeline.timeoutMs, 0, 24 * 60 * 60_000),
        maxPipelines: boundedInteger(source.pipeline?.maxPipelines, 2_048, 1, 100_000),
        unrefTimers: bool(source.pipeline?.unrefTimers, true),
      },
      legacy: {
        hash: deepMerge(this.profile.legacy.hash, source.legacy?.hash || {}),
        jwt: {
          ...deepMerge(this.profile.legacy.jwt, source.legacy?.jwt || {}),
          maxTokenBytes: boundedInteger(source.legacy?.jwt?.maxTokenBytes, 128 * 1024, 256, 16 * 1024 * 1024),
          maxHeaderBytes: boundedInteger(source.legacy?.jwt?.maxHeaderBytes, 16 * 1024, 64, 1024 * 1024),
          maxPayloadBytes: boundedInteger(source.legacy?.jwt?.maxPayloadBytes, 96 * 1024, 64, 16 * 1024 * 1024),
          maxSignatureBytes: boundedInteger(source.legacy?.jwt?.maxSignatureBytes, 16 * 1024, 32, 1024 * 1024),
        },
      },
      observability: {
        ...this.profile.observability,
        enabled: bool(source.observability?.enabled, true),
        prefix: text(source.observability?.prefix, 'rawnode_support'),
        maxSeries: boundedInteger(source.observability?.maxSeries, 4_096, 32, 1_000_000),
        historyLimit: boundedInteger(source.observability?.historyLimit, 512, 0, 100_000),
        recorderItems: boundedInteger(source.observability?.recorderItems, 1_000, 0, 100_000),
        recorderBytes: boundedInteger(source.observability?.recorderBytes, 8 * 1024 * 1024, 0, 1024 * 1024 * 1024),
      },
    });
    this.unknown = Object.keys(source).filter((key) => !TOP_LEVEL.has(key));
    if (this.profile.name === 'strict' && this.unknown.length) {
      throw new SupportConfigurationError(`Unknown RawNode Support configuration keys: ${this.unknown.join(', ')}`, {
        code: 'SUPPORT_CONFIGURATION_UNKNOWN_KEYS', details: { keys: this.unknown },
      });
    }
    this.fingerprint = createHash('sha256').update(stableStringify(this.values)).digest('hex');
  }

  get(path, fallback = undefined) {
    if (!path) return this.values;
    let current = this.values;
    for (const segment of String(path).split('.')) {
      if (current == null || !Object.prototype.hasOwnProperty.call(current, segment)) return fallback;
      current = current[segment];
    }
    return current;
  }

  has(path) { return this.get(path, Symbol.for('rawnode.support.missing')) !== Symbol.for('rawnode.support.missing'); }
  toJSON() { return structuredClone(this.values); }
  snapshot() { return Object.freeze({ ...this.toJSON(), fingerprint: this.fingerprint, unknown: Object.freeze([...this.unknown]) }); }
}

export default SupportConfiguration;
