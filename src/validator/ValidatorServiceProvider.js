'use strict';

const SchemaValidator = require('./src/submodules/app');
const Validator = require('./src/submodules/validator');
const EmailDomainValidator = require('./src/submodules/email-domain');
const { ValidatorManager } = require('./src/enterprise/ValidatorManager');
const { RawMongoValidationAdapter } = require('./src/enterprise/adapters/RawMongoValidationAdapter');
const { doctor, rules, explain, bench } = require('./src/enterprise/cli');
const { installValidatorEnterpriseServices } = require('./src/integrations/installValidatorEnterpriseServices');
const defaultConfig = require('./config/validator');

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; } catch { return fallback; }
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
function mergeConfig(base, overlay) {
  const output = { ...(base || {}) };
  for (const [key, value] of Object.entries(overlay || {})) {
    if (value && typeof value === 'object' && !Array.isArray(value) && base?.[key] && typeof base[key] === 'object' && !Array.isArray(base[key])) output[key] = mergeConfig(base[key], value);
    else output[key] = value;
  }
  return output;
}
function bind(app, kind, key, factory) {
  if (typeof app?.[kind] === 'function') return app[kind](key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory);
  if (typeof app?.container?.[kind] === 'function') return app.container[kind](key, factory);
  if (typeof app?.container?.bind === 'function') return app.container.bind(key, factory);
  throw new Error(`Application container cannot bind [${key}].`);
}
function tag(app, key, value) {
  for (const target of [app?.container, app]) {
    try { if (typeof target?.tag === 'function') { target.tag(key, value); return true; } } catch {}
  }
  return false;
}

class ValidatorDoctorCommand {
  constructor(app) { this.app = app; this.signature = 'validator:doctor'; this.description = 'Inspect validator compatibility, health, rules, and runtime configuration.'; }
  async handle() { return doctor({ manager: safeResolve(this.app, 'validator.manager'), profile: safeResolve(this.app, 'validator.manager')?.configuration?.get('profile') || 'enterprise' }); }
}
class ValidatorRulesCommand {
  constructor(app) { this.app = app; this.signature = 'validator:rules'; this.description = 'List registered validation rules and execution metadata.'; }
  async handle() { return rules({ manager: safeResolve(this.app, 'validator.manager'), profile: safeResolve(this.app, 'validator.manager')?.configuration?.get('profile') || 'enterprise' }); }
}
class ValidatorExplainCommand {
  constructor(app) { this.app = app; this.signature = 'validator:explain {schema}'; this.description = 'Compile and explain a validator schema.'; }
  async handle(schema) { return explain(schema, { manager: safeResolve(this.app, 'validator.manager'), profile: safeResolve(this.app, 'validator.manager')?.configuration?.get('profile') || 'enterprise' }); }
}
class ValidatorBenchCommand {
  constructor(app) { this.app = app; this.signature = 'validator:bench'; this.description = 'Run the built-in validator microbenchmark.'; }
  async handle(options = {}) { return bench({ manager: safeResolve(this.app, 'validator.manager'), ...options }); }
}

class ValidatorServiceProvider {
  static dependencies = ['app'];
  static priority = 20;

  constructor(app) {
    this.app = app;
    this._manager = null;
    this._email = null;
    this.validatorEnterprise = null;
  }

  register() {
    const app = this.app;
    bind(app, 'bind', 'validator', () => SchemaValidator);
    bind(app, 'bind', 'validator.schema', () => SchemaValidator);
    bind(app, 'bind', 'validator.primitive', () => Validator);

    bind(app, 'singleton', 'validator.manager', () => {
      const config = safeResolve(app, 'config');
      const configured = configGet(config, 'validator', defaultConfig) || defaultConfig;
      const manager = new ValidatorManager({
        ...mergeConfig(defaultConfig, configured),
        events: safeResolve(app, 'events'),
        logger: safeResolve(app, 'logger'),
      });
      const database = safeResolve(app, 'database') || safeResolve(app, 'db') || safeResolve(app, 'rawmongo');
      if (database) manager.registerAdapter('database', new RawMongoValidationAdapter({ db: database }), { owned: false });
      this._manager = manager;
      return manager;
    });

    bind(app, 'singleton', 'validator.registry', () => safeResolve(app, 'validator.manager').registry);
    bind(app, 'singleton', 'validator.compiler', () => safeResolve(app, 'validator.manager').compiler);
    bind(app, 'singleton', 'validator.metrics', () => safeResolve(app, 'validator.manager').metrics);
    bind(app, 'singleton', 'validator.messages', () => safeResolve(app, 'validator.manager').messages);
    bind(app, 'singleton', 'validator.health', () => safeResolve(app, 'validator.manager').health);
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
    for (const key of ['command.validator.doctor', 'command.validator.rules', 'command.validator.explain', 'command.validator.bench']) tag(app, key, 'console.command');

    const configured = configGet(safeResolve(app, 'config'), 'validator', defaultConfig) || defaultConfig;
    installValidatorEnterpriseServices(app, {
      provider: this,
      manager: safeResolve(app, 'validator.manager'),
      root: app?.rootPath || app?.basePath || process.cwd(),
      config: mergeConfig(defaultConfig, configured),
    });
    this.validatorEnterprise = safeResolve(app, 'validator.enterprise');
  }

  async boot() {
    const manager = safeResolve(this.app, 'validator.manager');
    const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
    await this.validatorEnterprise?.boot?.({ freeze: environment === 'production' });
    if (environment === 'production') manager?.freeze?.();
  }

  async teardown() {
    await this.validatorEnterprise?.close?.();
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
module.exports.mergeValidatorConfig = mergeConfig;
