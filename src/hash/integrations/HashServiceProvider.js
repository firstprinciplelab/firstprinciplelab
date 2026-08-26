'use strict';

import { Hash, HashManager } from '../hash/index.js';
import { AuthHasherAdapter } from './AuthHasherAdapter.js';
import { assertHashConfig } from '../config/validate.js';
import {
  HashDoctorCommand,
  HashCapabilitiesCommand,
  HashSelfTestCommand,
  HashPolicyCommand,
  HashInspectCommand,
  HashCalibrateCommand,
  HashBenchmarkCommand,
  HashMigrationPlanCommand,
} from '../console/index.js';

const COMPATIBILITY_PROFILES = new Set(['focused-v1', 'core-v1', 'app-v1']);

export class HashServiceProvider {
  static dependencies = ['app'];
  // AuthServiceProvider currently registers at priority 8. Running at 9 lets
  // this provider replace the legacy auth.hasher binding after all factories are
  // declared, while still making the canonical adapter available before boot.
  static priority = 9;

  constructor(app) {
    this.app = app;
    this._manager = null;
    this._closing = null;
  }

  register() {
    const app = this.app;
    const config = safeResolve(app, 'config');
    const raw = firstDefined(configGet(config, 'hash'), configGet(config, 'hashing'), {});
    const configured = raw && Object.keys(raw).length > 0;
    const profile = String(raw.profile || (configured ? 'balanced' : 'focused-v1'));
    const options = {
      ...raw,
      profile,
      pepper: process.env.HASH_PEPPER ?? raw.pepper,
      pepperId: process.env.HASH_PEPPER_ID || raw.pepperId,
      logger: safeResolve(app, 'logger'),
    };
    const validation = assertHashConfig(options, { production: options.production });
    const logger = safeResolve(app, 'logger');
    for (const warning of validation.warnings) logger?.warn?.('[Hash] configuration warning', warning);

    app.singleton('hash.manager', () => {
      if (this._manager) return this._manager;
      const Engine = COMPATIBILITY_PROFILES.has(profile) ? Hash : HashManager;
      this._manager = new Engine(options);
      return this._manager;
    });
    app.singleton('hash', () => app.resolve('hash.manager'));
    app.singleton('hash.password', () => app.resolve('hash.manager').passwordService);
    app.singleton('hash.digest', () => app.resolve('hash.manager').digestService);
    app.singleton('hash.hmac', () => app.resolve('hash.manager').macService);
    app.singleton('hash.metrics', () => app.resolve('hash.manager').metrics);
    app.singleton('hash.health', () => app.resolve('hash.manager').healthService);
    app.singleton('hash.keyring', () => app.resolve('hash.manager').keyring);
    app.singleton('hash.auth', () => new AuthHasherAdapter(app.resolve('hash.manager')));
    app.singleton('auth.hasher', () => app.resolve('hash.auth'));
    const commands = Object.freeze({
      'command.hash.doctor': HashDoctorCommand,
      'command.hash.capabilities': HashCapabilitiesCommand,
      'command.hash.self-test': HashSelfTestCommand,
      'command.hash.policy': HashPolicyCommand,
      'command.hash.inspect': HashInspectCommand,
      'command.hash.calibrate': HashCalibrateCommand,
      'command.hash.bench': HashBenchmarkCommand,
      'command.hash.migrate-plan': HashMigrationPlanCommand,
    });
    for (const [binding, Command] of Object.entries(commands)) {
      app.singleton(binding, () => new Command(app));
      safeTag(app, binding, 'console.command');
    }

    logger?.info?.('[Hash] canonical cryptography runtime registered', { profile });
  }

  async boot() {
    const config = safeResolve(this.app, 'config');
    const validateOnBoot = Boolean(firstDefined(
      configGet(config, 'hash.validateOnBoot'),
      configGet(config, 'hashing.validateOnBoot'),
      process.env.NODE_ENV === 'production',
    ));
    if (!validateOnBoot) return;
    const manager = this.app.resolve('hash.manager');
    const health = await manager.doctor();
    if (!health.ok) {
      const error = new Error('RawNode Hash failed its production boot validation');
      error.code = 'HASH_BOOT_VALIDATION_FAILED';
      error.details = health;
      throw error;
    }
  }

  async teardown() {
    if (!this._manager) return;
    if (!this._closing) this._closing = this._manager.dispose({ drain: true, timeoutMs: 30_000 });
    await this._closing;
    this._manager = null;
  }

  async tearDown() { return this.teardown(); }
  async shutdown() { return this.teardown(); }
  async terminate() { return this.teardown(); }
}

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}

function configGet(config, key, fallback = undefined) {
  try {
    if (typeof config?.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  const parts = String(key).split('.');
  let current = config;
  for (const part of parts) {
    if (current == null) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

function firstDefined(...values) { return values.find((value) => value !== undefined && value !== null); }

function safeTag(app, key, tag) {
  try {
    if (typeof app?.tag === 'function') app.tag(key, tag);
    else if (typeof app?.container?.tag === 'function') app.container.tag(key, tag);
  } catch {}
}

export default HashServiceProvider;
