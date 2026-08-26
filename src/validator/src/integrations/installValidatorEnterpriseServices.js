'use strict';

const SchemaValidator = require('../submodules/app');
const Validator = require('../submodules/validator');
const Enterprise = require('../enterprise');
const { UniversalRuntimeLoader } = require('../runtime/node/UniversalRuntimeLoader');
const { ValidatorManifestManager } = require('../manifest/ValidatorManifestManager');
const { ValidatorCompatibilityLab } = require('../compatibility/ValidatorCompatibilityLab');
const { ValidatorStudioManager } = require('../studio/ValidatorStudioManager');
const { createValidatorStudioCommandClasses } = require('../studio/commands');
const { RemoteValidationController } = require('./RemoteValidationController');
const { ValidationTransportBridge } = require('./ValidationTransportBridge');
const { safeResolve } = require('../platform/support');

function hasBinding(app, key) {
  for (const target of [app, app?.container]) {
    try { if (target?.bound?.(key) || target?.has?.(key)) return true; } catch {}
  }
  return false;
}
function bindSingleton(app, key, factory) {
  if (hasBinding(app, key)) return false;
  if (typeof app?.singleton === 'function') { app.singleton(key, factory); return true; }
  if (typeof app?.bind === 'function') { app.bind(key, factory); return true; }
  if (typeof app?.container?.singleton === 'function') { app.container.singleton(key, factory); return true; }
  if (typeof app?.container?.bind === 'function') { app.container.bind(key, factory); return true; }
  throw new TypeError(`Application container cannot bind [${key}].`);
}
function bindValue(app, key, value) { return bindSingleton(app, key, () => value); }
function tag(app, key, value) {
  for (const target of [app?.container, app]) {
    try { if (typeof target?.tag === 'function') { target.tag(key, value); return true; } } catch {}
  }
  return false;
}
function configGet(app, key, fallback = undefined) {
  const config = safeResolve(app, 'config');
  try { const value = config?.get?.(key); return value === undefined ? fallback : value; } catch { return fallback; }
}
function defineHelper(app, name, callback) {
  try { if (typeof app?.[name] !== 'function') Object.defineProperty(app, name, { configurable: true, enumerable: false, writable: false, value: callback }); } catch {}
}

function createCompatibilityApi() {
  return {
    Validator,
    SchemaValidator,
    ...Enterprise,
  };
}

function installValidatorEnterpriseServices(app, options = {}) {
  if (!app) throw new TypeError('installValidatorEnterpriseServices() requires an application.');
  const existing = safeResolve(app, 'validator.studio');
  if (existing) return existing;

  const manager = options.manager || safeResolve(app, 'validator.manager') || new Enterprise.ValidatorManager(options.config || {});
  const root = options.root || app.rootPath || app.basePath || process.cwd();
  const events = options.events || safeResolve(app, 'events');
  const logger = options.logger || safeResolve(app, 'logger');
  const configuration = options.config || configGet(app, 'validator', {}) || {};
  const universal = options.universal || new UniversalRuntimeLoader({
    ...(configuration.universal || {}),
    configuration: configuration.universal?.configuration,
  });
  const manifest = options.manifest || new ValidatorManifestManager({
    manager,
    root,
    path: configuration.manifest?.path,
    ...(configuration.manifest || {}),
  });
  const compatibility = options.compatibility || new ValidatorCompatibilityLab({
    api: options.api || createCompatibilityApi(),
    manager,
    universal,
    root,
    baselineFile: configuration.compatibility?.baselineFile,
    corpus: options.corpus,
  });
  const studio = options.studio || new ValidatorStudioManager({
    app,
    root,
    manager,
    universal,
    manifest,
    compatibility,
    events,
    logger,
    config: configuration.studio || {},
  });
  const remote = options.remote || new RemoteValidationController({
    studio,
    security: options.security || safeResolve(app, 'security'),
    ...(configuration.remote || {}),
  });
  const transports = options.transports || new ValidationTransportBridge({ controller: remote, events });

  const services = {
    'validator.universal': universal,
    'validator.runtime.node': universal,
    'validator.manifest': manifest,
    'validator.compatibility': compatibility,
    'validator.studio': studio,
    'validator.remote': remote,
    'validator.transport': transports,
  };
  for (const [key, value] of Object.entries(services)) bindValue(app, key, value);

  const classes = createValidatorStudioCommandClasses();
  const commandKeys = [];
  for (let index = 0; index < classes.length; index++) {
    const Command = classes[index];
    const instance = new Command(app, studio);
    const name = String(instance.signature || Command.name).split(/\s+/)[0];
    const key = `command.validator.enterprise.${index}.${name.replace(/:/g, '.')}`;
    if (bindValue(app, key, instance)) {
      tag(app, key, 'console.command');
      commandKeys.push(key);
    }
  }

  defineHelper(app, 'validatorManager', () => manager);
  defineHelper(app, 'validationStudio', () => studio);
  defineHelper(app, 'validatorManifest', () => manifest);
  defineHelper(app, 'validatorCompatibility', () => compatibility);
  defineHelper(app, 'validate', (schema, data, context = {}, validateOptions = {}) => manager.validateAsync(schema, data, context, validateOptions));
  defineHelper(app, 'validateWith', (schemaId, data, context = {}, validateOptions = {}) => studio.validate(schemaId, data, context, validateOptions));

  try {
    app.consoleNamespace?.('validator', {
      label: 'Validation Studio',
      description: 'Universal schemas, browser manifests, compatibility, parity, security, traces, and release gates.',
      order: 64,
    });
  } catch {}

  const runtime = Object.freeze({
    manager,
    universal,
    manifest,
    compatibility,
    studio,
    remote,
    transports,
    commandKeys: Object.freeze(commandKeys),
    async boot(bootOptions = {}) {
      if (configuration.studio?.discoverOnBoot === true) await studio.initialize({ discover: true });
      if (configuration.compatibility?.checkOnBoot === true) {
        const report = await compatibility.doctor({ requireBehavior: configuration.compatibility.requireBaseline === true, parity: configuration.compatibility.parityOnBoot === true });
        if (!report.ok && configuration.compatibility.failBoot === true) throw Object.assign(new Error('Validator compatibility boot gate failed.'), { code: 'VALIDATOR_COMPATIBILITY_BOOT_FAILED', report });
      }
      if (configuration.manifest?.verifyOnBoot === true) {
        const report = await manifest.verify({ required: configuration.manifest.required === true, compareCurrent: configuration.manifest.compareCurrentOnBoot === true });
        if (!report.ok && configuration.manifest.failBoot !== false) throw Object.assign(new Error('Validator manifest boot gate failed.'), { code: 'VALIDATOR_MANIFEST_BOOT_FAILED', report });
      }
      if (bootOptions.freeze === true || configuration.freezeOnBoot === true) manager.freeze();
      return runtime;
    },
    async close() {
      await studio.close();
      await universal.close();
    },
    snapshot() {
      return {
        manager: manager.healthSnapshot?.() || null,
        universal: universal.snapshot(),
        manifest: manifest.snapshot(),
        compatibility: compatibility.snapshot(),
        studio: studio.snapshot(),
        remote: remote.snapshot(),
        transports: transports.snapshot(),
        commands: [...commandKeys],
      };
    },
  });
  bindValue(app, 'validator.enterprise', runtime);
  if (options.provider) options.provider.validatorEnterprise = runtime;
  return studio;
}

module.exports = { installValidatorEnterpriseServices, hasBinding, bindSingleton, bindValue, tag };
