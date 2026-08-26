'use strict';

import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Facade } from './Facade.js';
import { LegacyAdapterError } from './errors/SupportError.js';
import { safeResolve } from './safe.js';

const scryptAsync = promisify(scrypt);
const LEGACY = /^(?<salt>[0-9a-f]{32}):(?<hash>[0-9a-f]{128})$/i;
const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  generate: 'legacy',
  malformedReturnsFalse: true,
  verifyCanonical: true,
  diagnostics: true,
});

let globalSettings = { ...DEFAULT_SETTINGS };
let globalManagerOverride = null;
let globalSupportRuntime = null;
const applicationSettings = new WeakMap();
const applicationManagers = new WeakMap();
const applicationRuntimes = new WeakMap();

function activeApplication(options = {}) {
  return options.app || options.application || Facade.getApplication?.() || null;
}

/**
 * Legacy-compatible password helper.
 * Existing salt:hash records remain byte-for-byte compatible. Canonical PHC
 * records are delegated to RawNode Hash when its manager is available.
 */
export class Hash {
  static configure(options = {}, context = {}) {
    const input = { ...(options || {}) };
    const app = context.app || context.application || input.app || input.application || null;
    delete input.app;
    delete input.application;
    if (app) applicationSettings.set(app, { ...this._settings({ app }), ...input });
    else globalSettings = { ...globalSettings, ...input };
    return this;
  }

  static setManager(manager, options = {}) {
    const app = options.app || options.application || manager?.app || null;
    if (app) {
      if (manager) applicationManagers.set(app, manager);
      else applicationManagers.delete(app);
    } else globalManagerOverride = manager || null;
    return manager;
  }

  static setRuntime(runtime, options = {}) {
    const app = options.app || options.application || runtime?.app || null;
    if (app) {
      if (runtime) applicationRuntimes.set(app, runtime);
      else applicationRuntimes.delete(app);
    } else globalSupportRuntime = runtime || null;
    return runtime;
  }

  static clearApplication(app) {
    if (!app) return false;
    const settings = applicationSettings.delete(app);
    const manager = applicationManagers.delete(app);
    const runtime = applicationRuntimes.delete(app);
    return settings || manager || runtime;
  }

  static setApplication(app) { Facade.setApplication(app); return app; }

  static manager(options = {}) {
    if (options.manager) return options.manager;
    const app = activeApplication(options);
    if (app && applicationManagers.has(app)) return applicationManagers.get(app);
    if (globalManagerOverride) return globalManagerOverride;
    return safeResolve(app, 'hash.manager', null) || safeResolve(app, 'hash', null);
  }

  /** Preserve the original public method and record format. */
  static async make(plainText, options = {}) {
    const settings = this._settings(options);
    this._assertEnabled(options, settings);
    const mode = options.format || options.generate || settings.generate;
    const manager = this.manager(options);
    if (mode !== 'legacy' && manager && typeof manager.make === 'function') {
      this._record('hash:canonical:make', {}, options, settings);
      return await manager.make(plainText, options);
    }
    return await this.makeLegacy(plainText, options);
  }

  static async makeLegacy(plainText, options = {}) {
    const settings = this._settings(options);
    this._assertEnabled(options, settings);
    const saltBytes = Number.isSafeInteger(options.saltBytes) ? options.saltBytes : 16;
    const keyLength = Number.isSafeInteger(options.keyLength) ? options.keyLength : 64;
    if (saltBytes !== 16 || keyLength !== 64) {
      throw new LegacyAdapterError('Legacy RawNode Support hashes require a 16-byte salt and 64-byte derived key.', { code: 'SUPPORT_LEGACY_HASH_PARAMETERS_INVALID' });
    }
    const salt = randomBytes(16).toString('hex');
    const derived = Buffer.from(await scryptAsync(plainText, salt, 64));
    try {
      this._record('hash:legacy:make', {}, options, settings);
      return `${salt}:${derived.toString('hex')}`;
    } finally { derived.fill(0); }
  }

  static async makeModern(plainText, options = {}) {
    const manager = this.manager(options);
    if (!manager || typeof manager.make !== 'function') {
      throw new LegacyAdapterError('RawNode Hash manager is unavailable for canonical password hashing.', { code: 'SUPPORT_HASH_MANAGER_UNAVAILABLE' });
    }
    return await manager.make(plainText, options);
  }

  static async check(plainText, storedHash, options = {}) {
    const settings = this._settings(options);
    this._assertEnabled(options, settings);
    const inspected = this.inspect(storedHash, options);
    if (inspected.format === 'legacy') return await this.checkLegacy(plainText, storedHash, options);
    const manager = this.manager(options);
    if (settings.verifyCanonical !== false && manager && typeof manager.check === 'function') {
      try {
        const result = await manager.check(plainText, storedHash, { universal: true, ...options });
        this._record('hash:canonical:verify', { ok: result === true }, options, settings);
        return result === true;
      } catch (error) {
        if (options.throw === true || settings.malformedReturnsFalse === false) throw error;
        return false;
      }
    }
    if (options.throw === true || settings.malformedReturnsFalse === false) {
      throw new LegacyAdapterError('Unsupported password hash record.', { code: 'SUPPORT_HASH_RECORD_UNSUPPORTED' });
    }
    return false;
  }

  static async verify(plainText, storedHash, options = {}) { return await this.check(plainText, storedHash, options); }

  static async checkLegacy(plainText, storedHash, options = {}) {
    const settings = this._settings(options);
    const parsed = LEGACY.exec(String(storedHash || ''));
    if (!parsed) {
      if (options.throw === true || settings.malformedReturnsFalse === false) {
        throw new LegacyAdapterError('Malformed legacy RawNode Support password record.', { code: 'SUPPORT_LEGACY_HASH_MALFORMED' });
      }
      return false;
    }
    const expected = Buffer.from(parsed.groups.hash, 'hex');
    let derived;
    try {
      derived = Buffer.from(await scryptAsync(plainText, parsed.groups.salt, 64));
      const ok = expected.length === derived.length && timingSafeEqual(expected, derived);
      this._record('hash:legacy:verify', { ok }, options, settings);
      return ok;
    } catch (error) {
      if (options.throw === true || settings.malformedReturnsFalse === false) throw error;
      return false;
    } finally {
      expected.fill(0);
      derived?.fill?.(0);
    }
  }

  static inspect(storedHash, options = {}) {
    const text = typeof storedHash === 'string' ? storedHash : '';
    const match = LEGACY.exec(text);
    if (match) {
      return Object.freeze({
        valid: true,
        format: 'legacy',
        algorithm: 'scrypt',
        saltBytes: 16,
        keyBytes: 64,
        recordBytes: Buffer.byteLength(text),
        legacy: true,
      });
    }
    const manager = this.manager(options);
    if (manager && typeof manager.inspect === 'function' && text) {
      try {
        const value = manager.inspect(text, options);
        const valid = value?.valid !== false;
        return Object.freeze({ valid, format: 'canonical', legacy: false, value });
      } catch {}
    }
    return Object.freeze({ valid: false, format: 'unknown', legacy: false, recordBytes: Buffer.byteLength(text) });
  }

  static needsRehash(storedHash, options = {}) {
    const inspected = this.inspect(storedHash, options);
    if (inspected.format === 'legacy') return this.manager(options) != null;
    const manager = this.manager(options);
    if (manager && typeof manager.needsRehash === 'function') {
      try {
        const result = manager.needsRehash(storedHash, options);
        return typeof result === 'object' ? result.needsRehash === true : result === true;
      } catch { return false; }
    }
    return false;
  }

  static async verifyDetailed(plainText, storedHash, options = {}) {
    const ok = await this.check(plainText, storedHash, options);
    const inspection = this.inspect(storedHash, options);
    return Object.freeze({ ok, valid: ok, inspection, needsRehash: ok && this.needsRehash(storedHash, options) });
  }

  static async checkAndUpgrade(plainText, storedHash, options = {}) {
    const result = await this.verifyDetailed(plainText, storedHash, options);
    if (!result.ok || !result.needsRehash) return Object.freeze({ ...result, upgraded: false, hash: storedHash });
    const upgradedHash = await this.makeModern(plainText, options);
    if (typeof options.persist === 'function') await options.persist(upgradedHash, { previous: storedHash, result });
    this._record('hash:legacy:upgraded', {}, options);
    return Object.freeze({ ...result, upgraded: true, hash: upgradedHash, upgradedHash });
  }

  static _settings(options = {}) {
    const app = activeApplication(options);
    return app && applicationSettings.has(app) ? applicationSettings.get(app) : globalSettings;
  }

  static _runtime(options = {}) {
    const app = activeApplication(options);
    return app && applicationRuntimes.has(app) ? applicationRuntimes.get(app) : globalSupportRuntime;
  }

  static _assertEnabled(options = {}, settings = this._settings(options)) {
    if (settings.enabled === false) {
      throw new LegacyAdapterError('Legacy RawNode Support Hash adapter is disabled.', { code: 'SUPPORT_LEGACY_HASH_DISABLED' });
    }
  }

  static _record(event, payload = {}, options = {}, settings = this._settings(options)) {
    if (settings.diagnostics === false) return;
    const runtime = this._runtime(options);
    if (runtime?.legacy?.hash) runtime.legacy.hash[event] = (runtime.legacy.hash[event] || 0) + 1;
    runtime?.metrics?.increment?.('legacy_hash_operations_total', {
      operation: event,
      result: payload.ok === undefined ? 'unknown' : payload.ok ? 'ok' : 'failed',
    });
    runtime?.recorder?.record?.(`legacy:${event}`, payload);
  }
}

export default Hash;
