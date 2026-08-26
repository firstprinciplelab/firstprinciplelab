'use strict';

const SchemaValidator = require('./src/submodules/app');
const Validator = require('./src/submodules/validator');
const EmailDomainValidator = require('./src/submodules/email-domain');
const { ValidatorManager } = require('./src/enterprise/ValidatorManager');
const { RawMongoValidationAdapter } = require('./src/enterprise/adapters/RawMongoValidationAdapter');
const { doctor, rules, explain, bench } = require('./src/enterprise/cli');
const defaultConfig = require('./config/validator');

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}
function configGet(config, key, fallback = undefined) {
  try {
    if (config?.get) {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}
function bind(app, kind, key, factory) {
  if (typeof app?.[kind] === 'function') return app[kind](key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory);
  throw new Error(`Application container cannot bind [${key}].`);
}

class ValidatorDoctorCommand {
  constructor(app) { this.app = app; this.signature = 'validator:doctor'; this.description = 'Inspect validator compatibility, health, rules, and runtime configuration.'; }
  async handle() { return doctor({ profile: safeResolve(this.app, 'validator.manager')?.configuration?.get('profile') || 'enterprise' }); }
}
class ValidatorRulesCommand {
  constructor(app) { this.app = app; this.signature = 'validator:rules'; this.description = 'List registered validation rules and execution metadata.'; }
  async handle() { return rules({ profile: safeResolve(this.app, 'validator.manager')?.configuration?.get('profile') || 'enterprise' }); }
}
class ValidatorExplainCommand {
  constructor(app) { this.app = app; this.signature = 'validator:explain {schema}'; this.description = 'Compile and explain a validator schema.'; }
  async handle(schema) { return explain(schema, { profile: safeResolve(this.app, 'validator.manager')?.configuration?.get('profile') || 'enterprise' }); }
}
class ValidatorBenchCommand {
  constructor(app) { this.app = app; this.signature = 'validator:bench'; this.description = 'Run the built-in validator microbenchmark.'; }
  async handle(options = {}) { return bench(options); }
}

class ValidatorServiceProvider {
  static dependencies = ['app'];
  static priority = 20;

  constructor(app) { this.app = app; this._manager = null; this._email = null; }

  register() {
    const app = this.app;
    bind(app, 'bind', 'validator', () => SchemaValidator);
    bind(app, 'bind', 'validator.schema', () => SchemaValidator);
    bind(app, 'bind', 'validator.primitive', () => Validator);

    bind(app, 'singleton', 'validator.manager', () => {
      const config = safeResolve(app, 'config');
      const configured = configGet(config, 'validator', defaultConfig) || defaultConfig;
      const manager = new ValidatorManager({
        ...defaultConfig,
        ...configured,
        limits: { ...defaultConfig.limits, ...(configured.limits || {}) },
        observability: { ...defaultConfig.observability, ...(configured.observability || {}) },
        worker: { ...defaultConfig.worker, ...(configured.worker || {}) },
        events: safeResolve(app, 'events'),
        logger: safeResolve(app, 'logger'),
      });
      const database = safeResolve(app, 'database') || safeResolve(app, 'db') || safeResolve(app, 'rawmongo');
      if (database) manager.registerAdapter('database', new RawMongoValidationAdapter({ db: database }), { owned: true });
      this._manager = manager;
      return manager;
    });

    bind(app, 'singleton', 'validator.registry', () => app.resolve('validator.manager').registry);
    bind(app, 'singleton', 'validator.compiler', () => app.resolve('validator.manager').compiler);
    bind(app, 'singleton', 'validator.metrics', () => app.resolve('validator.manager').metrics);
    bind(app, 'singleton', 'validator.messages', () => app.resolve('validator.manager').messages);
    bind(app, 'singleton', 'validator.health', () => app.resolve('validator.manager').health);
    bind(app, 'singleton', 'validator.email', () => {
      const config = safeResolve(app, 'config');
      const emailOptions = configGet(config, 'validator.email', defaultConfig.email) || defaultConfig.email;
      this._email = new EmailDomainValidator(emailOptions);
      return this._email;
    });

    bind(app, 'singleton', 'command.validator.doctor', () => new ValidatorDoctorCommand(app));
    bind(app, 'singleton', 'command.validator.rules', () => new ValidatorRulesCommand(app));
    bind(app, 'singleton', 'command.validator.explain', () => new ValidatorExplainCommand(app));
    bind(app, 'singleton', 'command.validator.bench', () => new ValidatorBenchCommand(app));

    const container = app?.container || app;
    for (const key of ['command.validator.doctor', 'command.validator.rules', 'command.validator.explain', 'command.validator.bench']) {
      try { container?.tag?.(key, 'console.command'); } catch {}
    }
  }

  async boot() {
    const manager = safeResolve(this.app, 'validator.manager');
    const environment = process.env.APP_ENV || process.env.NODE_ENV;
    if (environment === 'production') manager?.freeze?.();
  }

  async teardown() {
    await this._email?.close?.();
    await this._manager?.close?.();
  }
}

module.exports = ValidatorServiceProvider;
module.exports.ValidatorServiceProvider = ValidatorServiceProvider;
module.exports.ValidatorDoctorCommand = ValidatorDoctorCommand;
module.exports.ValidatorRulesCommand = ValidatorRulesCommand;
module.exports.ValidatorExplainCommand = ValidatorExplainCommand;
module.exports.ValidatorBenchCommand = ValidatorBenchCommand;
