'use strict';

const { createBSON } = require('./BsonRuntime.js');
const {
  BsonDoctorCommand,
  BsonCompatibilityCommand,
  BsonBenchCommand,
  BsonInspectCommand,
} = require('../console/commands.js');

function safeResolve(app, key, fallback = undefined) {
  try {
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

function configValue(config, key, fallback) {
  try {
    if (typeof config?.get === 'function') return config.get(key, fallback) ?? fallback;
  } catch {}
  if (config && typeof config === 'object') {
    const parts = key.split('.');
    let value = config;
    for (const part of parts) value = value?.[part];
    return value ?? fallback;
  }
  return fallback;
}

class BsonServiceProvider {
  static dependencies = ['app'];
  static priority = 4;

  constructor(app) {
    this.app = app;
    this.runtime = null;
  }

  register() {
    const app = this.app;
    const factory = () => {
      const config = safeResolve(app, 'config', null);
      const options = configValue(config, 'bson', {});
      this.runtime = createBSON({
        ...options,
        dependencies: {
          events: safeResolve(app, 'events', null),
          logger: safeResolve(app, 'logger', null),
          toBSONAllowlist: safeResolve(app, 'bson.toBSONAllowlist', []),
        },
      });
      return this.runtime;
    };

    if (typeof app?.singleton !== 'function') {
      throw new TypeError('BsonServiceProvider requires app.singleton()');
    }

    app.singleton('bson', factory);
    app.singleton('bson.encoder', () => safeResolve(app, 'bson').encoder());
    app.singleton('bson.decoder', () => safeResolve(app, 'bson').decoder());
    app.singleton('bson.metrics', () => safeResolve(app, 'bson').metrics);
    app.singleton('bson.health', () => safeResolve(app, 'bson').health);
    app.singleton('bson.rawmongo', () => {
      const { RawMongoBsonCodec } = require('../integrations/rawmongo/RawMongoBsonCodec.js');
      return new RawMongoBsonCodec(safeResolve(app, 'bson'));
    });

    app.alias?.('bson.codec', 'bson');
    app.alias?.('BSON', 'bson');

    const commands = [
      BsonDoctorCommand,
      BsonCompatibilityCommand,
      BsonBenchCommand,
      BsonInspectCommand,
    ];
    for (const Command of commands) {
      const key = `console.command.${Command.command}`;
      app.singleton(key, () => new Command(safeResolve(app, 'bson')));
      app.tag?.(key, 'console.command');
    }
  }

  async boot() {
    const runtime = safeResolve(this.app, 'bson', this.runtime);
    if ((process.env.APP_ENV || process.env.NODE_ENV) === 'production') runtime?.freeze?.();
  }

  async teardown() {
    const rawmongo = safeResolve(this.app, 'bson.rawmongo', null);
    await rawmongo?.close?.();
    await this.runtime?.close?.();
    this.runtime = null;
  }
}

module.exports = { BsonServiceProvider };
