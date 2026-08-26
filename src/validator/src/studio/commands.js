'use strict';

function bool(value) { return value === true || ['1', 'true', 'yes', 'on'].includes(String(value || '').toLowerCase()); }
function option(input, name, fallback = undefined) {
  if (input && Object.prototype.hasOwnProperty.call(input, name)) return input[name];
  return fallback;
}

class BaseValidatorStudioCommand {
  constructor(app, studio) { this.app = app; this.studio = studio; }
  async output(value, options = {}) {
    if (options.return === true || !this.app?.resolve) return value;
    const consoleService = (() => { try { return this.app.resolve('console.output') || this.app.resolve('console'); } catch { return null; } })();
    if (consoleService?.json && options.json) consoleService.json(value);
    else if (consoleService?.write) consoleService.write(`${JSON.stringify(value, null, 2)}\n`);
    return value;
  }
}

class ValidatorStudioDoctorCommand extends BaseValidatorStudioCommand {
  constructor(app, studio) { super(app, studio); this.signature = 'validator:studio:doctor {--manifest} {--behavior} {--json}'; this.description = 'Inspect Validation Studio, compatibility, manifests, security, and runtime health.'; }
  async handle(options = {}) { const result = await this.studio.doctor({ requireManifest: bool(options.manifest), requireBehavior: bool(options.behavior), includeSnapshot: bool(options.verbose) }); return await this.output(result, options); }
}
class ValidatorSchemaListCommand extends BaseValidatorStudioCommand {
  constructor(app, studio) { super(app, studio); this.signature = 'validator:schema:list {--json}'; this.description = 'List registered Validation Studio schemas.'; }
  async handle(options = {}) { await this.studio.initialize({ discover: true }); return await this.output({ ok: true, schemas: this.studio.schemas() }, options); }
}
class ValidatorSchemaShowCommand extends BaseValidatorStudioCommand {
  constructor(app, studio) { super(app, studio); this.signature = 'validator:schema:show {schema} {--json}'; this.description = 'Compile, analyze, and explain a registered validation schema.'; }
  async handle(schema, options = {}) { return await this.output(await this.studio.describe(schema), options); }
}
class ValidatorManifestBuildCommand extends BaseValidatorStudioCommand {
  constructor(app, studio) { super(app, studio); this.signature = 'validator:manifest:build {--schema=} {--target=browser} {--write} {--json}'; this.description = 'Build a browser-safe validator manifest.'; }
  async handle(options = {}) { await this.studio.initialize({ discover: true }); const input = { id: option(options, 'schema'), target: option(options, 'target', 'browser') }; const manifest = this.studio.buildManifest(input); const write = bool(options.write) ? await this.studio.writeManifest({ ...input, manifest }) : null; return await this.output({ ok: true, manifest, write }, options); }
}
class ValidatorManifestVerifyCommand extends BaseValidatorStudioCommand {
  constructor(app, studio) { super(app, studio); this.signature = 'validator:manifest:verify {--current} {--required} {--json}'; this.description = 'Verify validator manifest integrity and deployment drift.'; }
  async handle(options = {}) { return await this.output(await this.studio.verifyManifest({ compareCurrent: bool(options.current), required: bool(options.required) }), options); }
}
class ValidatorManifestDiffCommand extends BaseValidatorStudioCommand {
  constructor(app, studio) { super(app, studio); this.signature = 'validator:manifest:diff {--json}'; this.description = 'Compare stored and current validator manifests.'; }
  async handle(options = {}) { return await this.output(await this.studio.diffManifest(), options); }
}
class ValidatorCompatibilityCommand extends BaseValidatorStudioCommand {
  constructor(app, studio) { super(app, studio); this.signature = 'validator:compatibility {--write-baseline} {--required} {--json}'; this.description = 'Run validator public-surface and behavioral compatibility contracts.'; }
  async handle(options = {}) { if (bool(options['write-baseline'] || options.writeBaseline)) return await this.output(await this.studio.compatibility.writeBaseline(undefined, options), options); return await this.output(await this.studio.compatibility.doctor({ requireBehavior: bool(options.required), parity: false }), options); }
}
class ValidatorParityCommand extends BaseValidatorStudioCommand {
  constructor(app, studio) { super(app, studio); this.signature = 'validator:parity {schema?} {--story=} {--json}'; this.description = 'Compare the current and universal validation engines.'; }
  async handle(schema, options = {}) { await this.studio.initialize({ discover: true }); if (options.story) { const story = this.studio.registry.story(options.story); if (!story) throw new Error(`Validation story [${options.story}] is not registered.`); return await this.output(await this.studio.parity(story.schema, story.data, story.context, options), options); } if (schema) return await this.output(await this.studio.parity(schema, options.data || {}, options.context || {}, options), options); return await this.output(await this.studio.compatibility.parity(options), options); }
}
class ValidatorStoryRunCommand extends BaseValidatorStudioCommand {
  constructor(app, studio) { super(app, studio); this.signature = 'validator:story:run {story} {--runtime=current} {--json}'; this.description = 'Run a Validation Studio story.'; }
  async handle(story, options = {}) { return await this.output(await this.studio.validateStory(story, options), options); }
}
class ValidatorStudioServeCommand extends BaseValidatorStudioCommand {
  constructor(app, studio) { super(app, studio); this.signature = 'validator:studio:serve {--host=127.0.0.1} {--port=0} {--allow-remote} {--json}'; this.description = 'Start the authenticated loopback Validation Studio API.'; this.allowTransportStart = true; this.allowBackgroundStart = true; }
  async handle(options = {}) { const address = await this.studio.startServer({ host: options.host, port: Number(options.port) || 0, allowRemote: bool(options['allow-remote'] || options.allowRemote), assertTransportStartAllowed: options.assertTransportStartAllowed, signal: options.signal }); return await this.output({ ok: true, address }, options); }
}
class MakeValidationSchemaCommand extends BaseValidatorStudioCommand {
  constructor(app, studio) { super(app, studio); this.signature = 'make:validation-schema {name} {--id=} {--force} {--dry-run}'; this.description = 'Generate a versioned Validation Studio schema.'; }
  async handle(name, options = {}) { return await this.output(await this.studio.generator.schema(name, { ...options, dryRun: bool(options['dry-run'] || options.dryRun), force: bool(options.force) }), options); }
}
class MakeValidationRuleCommand extends BaseValidatorStudioCommand {
  constructor(app, studio) { super(app, studio); this.signature = 'make:validation-rule {name} {--id=} {--force} {--dry-run}'; this.description = 'Generate a portable validation rule contract.'; }
  async handle(name, options = {}) { return await this.output(await this.studio.generator.rule(name, { ...options, dryRun: bool(options['dry-run'] || options.dryRun), force: bool(options.force) }), options); }
}
class MakeValidationStoryCommand extends BaseValidatorStudioCommand {
  constructor(app, studio) { super(app, studio); this.signature = 'make:validation-story {name} {--schema=} {--id=} {--force} {--dry-run}'; this.description = 'Generate a Validation Studio story fixture.'; }
  async handle(name, options = {}) { return await this.output(await this.studio.generator.story(name, { ...options, dryRun: bool(options['dry-run'] || options.dryRun), force: bool(options.force) }), options); }
}

function createValidatorStudioCommandClasses() {
  return [
    ValidatorStudioDoctorCommand,
    ValidatorSchemaListCommand,
    ValidatorSchemaShowCommand,
    ValidatorManifestBuildCommand,
    ValidatorManifestVerifyCommand,
    ValidatorManifestDiffCommand,
    ValidatorCompatibilityCommand,
    ValidatorParityCommand,
    ValidatorStoryRunCommand,
    ValidatorStudioServeCommand,
    MakeValidationSchemaCommand,
    MakeValidationRuleCommand,
    MakeValidationStoryCommand,
  ];
}

module.exports = {
  BaseValidatorStudioCommand,
  ValidatorStudioDoctorCommand,
  ValidatorSchemaListCommand,
  ValidatorSchemaShowCommand,
  ValidatorManifestBuildCommand,
  ValidatorManifestVerifyCommand,
  ValidatorManifestDiffCommand,
  ValidatorCompatibilityCommand,
  ValidatorParityCommand,
  ValidatorStoryRunCommand,
  ValidatorStudioServeCommand,
  MakeValidationSchemaCommand,
  MakeValidationRuleCommand,
  MakeValidationStoryCommand,
  createValidatorStudioCommandClasses,
};
