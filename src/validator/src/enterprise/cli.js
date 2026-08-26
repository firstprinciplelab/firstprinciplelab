'use strict';

const { readFile, mkdir, writeFile, access } = require('node:fs/promises');
const { performance } = require('node:perf_hooks');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { ValidatorManager } = require('./ValidatorManager');
const { CompatibilityProbe } = require('./compatibility/CompatibilityProbe');
const { UniversalRuntimeLoader } = require('../runtime/node/UniversalRuntimeLoader');
const { ValidatorManifestManager } = require('../manifest/ValidatorManifestManager');
const { ValidatorCompatibilityLab } = require('../compatibility/ValidatorCompatibilityLab');
const { ValidatorStudioManager } = require('../studio/ValidatorStudioManager');
const { ValidatorStudioGenerator } = require('../studio/generation/ValidatorStudioGenerator');

function parseArgs(argv) {
  const params = [];
  const options = Object.create(null);
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (!token.startsWith('--')) { params.push(token); continue; }
    const equal = token.indexOf('=');
    if (equal !== -1) { options[token.slice(2, equal)] = token.slice(equal + 1); continue; }
    const name = token.slice(2);
    const next = argv[index + 1];
    if (next != null && !next.startsWith('--')) { options[name] = next; index++; }
    else options[name] = true;
  }
  return { params, options };
}
function bool(value) { return value === true || ['1', 'true', 'yes', 'on'].includes(String(value || '').toLowerCase()); }

async function loadSchema(file) {
  if (!file) throw new Error('A schema file is required.');
  const absolute = path.resolve(process.cwd(), file);
  if (/\.json$/i.test(absolute)) return JSON.parse(await readFile(absolute, 'utf8'));
  const url = pathToFileURL(absolute); url.searchParams.set('rawnode_validator_cli', String(Date.now()));
  const mod = await import(url.href);
  return mod.default || mod.schema || mod;
}
async function loadData(value) {
  if (value == null || value === '') return {};
  const text = String(value);
  if (text.startsWith('@')) return JSON.parse(await readFile(path.resolve(process.cwd(), text.slice(1)), 'utf8'));
  try { return JSON.parse(text); }
  catch { return JSON.parse(await readFile(path.resolve(process.cwd(), text), 'utf8')); }
}
function print(value, json = false) { if (json || typeof value !== 'string') process.stdout.write(`${JSON.stringify(value, null, 2)}\n`); else process.stdout.write(`${value}\n`); }

function managerFor(options = {}) {
  if (options.manager && typeof options.manager.compile === 'function') return { manager: options.manager, owned: false };
  return { manager: new ValidatorManager({ profile: options.profile || 'enterprise', observability: { enabled: false }, compilerCacheMaxBytes: Number(options.compilerCacheMaxBytes) || undefined }), owned: true };
}
async function useManager(options, callback) {
  const { manager, owned } = managerFor(options);
  try { return await callback(manager); }
  finally { if (owned) await manager.close(); }
}
function compatibilityApi() { return { ...require('../index') }; }
async function standalone(options = {}) {
  const { manager, owned } = managerFor(options);
  const universal = new UniversalRuntimeLoader(options.universal || {});
  const manifest = new ValidatorManifestManager({ manager, root: process.cwd(), path: options.manifest || options.path || 'storage/framework/validator/validator-manifest.json' });
  const compatibility = new ValidatorCompatibilityLab({ api: compatibilityApi(), manager, universal, root: process.cwd(), baselineFile: options.baseline });
  const studio = new ValidatorStudioManager({ manager, universal, manifest, compatibility, root: process.cwd(), config: { discovery: { enabled: false }, historyLimit: 100 } });
  return { manager, owned, universal, manifest, compatibility, studio, async close() { await studio.close(); await universal.close(); if (owned) await manager.close(); } };
}

async function doctor(options = {}) {
  if (options.manager) {
    const api = compatibilityApi();
    const compatibility = new CompatibilityProbe(api).compare();
    const health = options.manager.healthSnapshot();
    return { ok: compatibility.ok && health.ok, compatibility, health, node: process.version, zeroDependencies: true };
  }
  const runtime = await standalone(options);
  try {
    const report = await runtime.studio.doctor({ requireBehavior: bool(options.behavior), requireManifest: bool(options.manifestRequired), parity: bool(options.parity) });
    return { ...report, node: process.version, zeroDependencies: true };
  } finally { await runtime.close(); }
}

async function rules(options = {}) {
  return await useManager(options, async (manager) => manager.rules().map((rule) => ({
    name: rule.name, aliases: rule.aliases, phase: rule.phase, kind: rule.kind,
    async: rule.async, workerSafe: rule.workerSafe, code: rule.code,
    capabilities: rule.capabilities, targets: rule.targets, deterministic: rule.deterministic,
    sideEffect: rule.sideEffect, batchable: rule.batchable, cacheable: rule.cacheable,
    privacy: rule.privacy, version: rule.version, owner: rule.owner,
  })));
}

async function explain(file, options = {}) { const schema = await loadSchema(file); return await useManager(options, async (manager) => manager.describe(schema)); }
async function checkSchema(file, options = {}) {
  const schema = await loadSchema(file);
  return await useManager(options, async (manager) => {
    const compiled = manager.compile(schema);
    return { ok: true, schemaId: compiled.id, version: compiled.version, fields: compiled.fields.length, async: compiled.async, workerSafe: compiled.workerSafe, diagnostics: compiled.diagnostics };
  });
}

function className(value, suffix = '') {
  const base = String(value || '').split(/[\/._\-\s:]+/).filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');
  if (!base) throw new Error('A generated class name is required.');
  return suffix && !base.endsWith(suffix) ? `${base}${suffix}` : base;
}
async function writeGenerated(file, source, options = {}) {
  const absolute = path.resolve(process.cwd(), file);
  if (options.dryRun === true) return { ok: true, dryRun: true, file: absolute, source };
  await mkdir(path.dirname(absolute), { recursive: true });
  if (options.force !== true) {
    try { await access(absolute); throw Object.assign(new Error(`Refusing to overwrite existing file [${absolute}]. Use --force to replace it.`), { code: 'VALIDATOR_GENERATOR_FILE_EXISTS' }); }
    catch (error) { if (error?.code !== 'ENOENT') throw error; }
  }
  await writeFile(absolute, source, 'utf8');
  return { ok: true, file: absolute };
}
async function makeRule(name, options = {}) {
  const ClassName = className(name, 'Rule'); const directory = options.dir || 'app/Rules'; const file = path.join(directory, `${ClassName}.js`);
  const source = `'use strict';\n\nexport default class ${ClassName} {\n  static name = '${ClassName.replace(/Rule$/, '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()}';\n  static async = false;\n  static workerSafe = true;\n  static capabilities = ['portable'];\n  static targets = ['universal', 'node', 'browser', 'worker'];\n  static code = '${ClassName.replace(/Rule$/, '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_INVALID';\n\n  validate(value, args, context) {\n    void args; void context;\n    return value !== undefined;\n  }\n}\n`;
  return writeGenerated(file, source, { force: bool(options.force), dryRun: bool(options['dry-run'] || options.dryRun) });
}
async function makeRequest(name, options = {}) {
  const ClassName = className(name, 'Request'); const directory = options.dir || 'app/Http/Requests'; const file = path.join(directory, `${ClassName}.js`);
  const source = `'use strict';\n\nimport { FormRequest, Rule, Schema } from '#validator';\n\nexport default class ${ClassName} extends FormRequest {\n  authorize() { return true; }\n  rules() { return Schema.object({\n    // name: Rule.string().required().trim().minLength(2),\n  }).stripUnknown(); }\n}\n`;
  return writeGenerated(file, source, { force: bool(options.force), dryRun: bool(options['dry-run'] || options.dryRun) });
}
async function makeValidator(name, options = {}) {
  const ClassName = className(name, 'Validator'); const directory = options.dir || 'app/Validators'; const file = path.join(directory, `${ClassName}.js`);
  const source = `'use strict';\n\nimport { Schema, Rule } from '#validator';\n\nexport const ${ClassName} = Schema.object({\n  // name: Rule.string().required().trim(),\n}).stripUnknown().id('${ClassName}');\n\nexport default ${ClassName};\n`;
  return writeGenerated(file, source, { force: bool(options.force), dryRun: bool(options['dry-run'] || options.dryRun) });
}

async function compatibility(options = {}) { const runtime = await standalone(options); try { if (bool(options.write || options['write-baseline'])) return await runtime.compatibility.writeBaseline(options.baseline, options); return await runtime.compatibility.doctor({ requireBehavior: bool(options.required), parity: false }); } finally { await runtime.close(); } }
async function parity(file, options = {}) {
  const schema = await loadSchema(file); const data = await loadData(options.data || options.input || '{}'); const runtime = await standalone(options);
  try { runtime.studio.registerSchema(options.id || path.basename(file).replace(/\.[^.]+$/, ''), schema, { replace: true }); return await runtime.studio.parity(options.id || path.basename(file).replace(/\.[^.]+$/, ''), data, {}, options); }
  finally { await runtime.close(); }
}
async function manifestBuild(file, options = {}) {
  const runtime = await standalone(options);
  try {
    if (file) { const schema = await loadSchema(file); runtime.studio.registerSchema(options.id || path.basename(file).replace(/\.[^.]+$/, ''), schema, { replace: true, version: options.version || '1.0.0' }); }
    const value = runtime.studio.buildManifest({ id: options.id, target: options.target || 'browser' });
    const write = bool(options.write) ? await runtime.manifest.write(value, { path: options.path }) : null;
    return { ok: true, manifest: value, write };
  } finally { await runtime.close(); }
}
async function manifestVerify(options = {}) { const runtime = await standalone(options); try { return await runtime.manifest.verify({ required: bool(options.required), compareCurrent: bool(options.current), path: options.path }); } finally { await runtime.close(); } }
async function manifestDiff(options = {}) { const runtime = await standalone(options); try { return await runtime.manifest.diff({ path: options.path }); } finally { await runtime.close(); } }
async function studioDoctor(options = {}) { const runtime = await standalone(options); try { return await runtime.studio.doctor({ requireBehavior: bool(options.behavior), requireManifest: bool(options.manifest) }); } finally { await runtime.close(); } }
async function studioServe(options = {}) {
  const runtime = await standalone(options);
  const address = await runtime.studio.startServer({ host: options.host || '127.0.0.1', port: Number(options.port) || 0, allowRemote: bool(options['allow-remote'] || options.allowRemote) });
  print({ ok: true, address }, true);
  const shutdown = async () => { await runtime.close(); process.exitCode = 0; };
  process.once('SIGINT', shutdown); process.once('SIGTERM', shutdown);
  await new Promise(() => {});
}
async function makeValidationSchema(name, options = {}) { return await new ValidatorStudioGenerator({ root: process.cwd() }).schema(name, { ...options, force: bool(options.force), dryRun: bool(options['dry-run'] || options.dryRun) }); }
async function makeValidationRule(name, options = {}) { return await new ValidatorStudioGenerator({ root: process.cwd() }).rule(name, { ...options, force: bool(options.force), dryRun: bool(options['dry-run'] || options.dryRun) }); }
async function makeValidationStory(name, options = {}) { return await new ValidatorStudioGenerator({ root: process.cwd() }).story(name, { ...options, force: bool(options.force), dryRun: bool(options['dry-run'] || options.dryRun) }); }

async function bench(options = {}) {
  const loops = Math.max(1, Number(options.loops || 50_000));
  const manager = options.manager || new ValidatorManager({ profile: options.profile || 'strict', observability: { enabled: false }, unknownKeys: 'strip' });
  const owned = !options.manager;
  const validator = manager.make({ username: 'required|string|minLength:3|maxLength:64', email: 'required|string|email', age: 'number|min:18|max:120' });
  const data = { username: 'rawnode', email: 'hello@rawnode.org', age: 30 };
  for (let index = 0; index < 1000; index++) validator.validate(data);
  const started = performance.now();
  for (let index = 0; index < loops; index++) validator.validate(data);
  const durationMs = performance.now() - started;
  if (owned) await manager.close();
  return { loops, durationMs, operationsPerSecond: loops / (durationMs / 1000), microsecondsPerValidation: durationMs * 1000 / loops };
}

function usage() {
  return [
    'RawNode Validator CLI', '',
    '  doctor [--profile=enterprise] [--behavior] [--manifest-required]',
    '  rules [--profile=enterprise]',
    '  explain <schema.js|schema.json>',
    '  check-schema <schema.js|schema.json>',
    '  compatibility [--write-baseline] [--required] [--baseline=path]',
    '  parity <schema.js|schema.json> [--data={...}|@fixture.json]',
    '  manifest:build [schema.js] [--id=name] [--target=browser] [--write]',
    '  manifest:verify [--required] [--current]',
    '  manifest:diff',
    '  studio:doctor',
    '  studio:serve [--host=127.0.0.1] [--port=0]',
    '  make:rule <name> [--force] [--dry-run]',
    '  make:request <name> [--force] [--dry-run]',
    '  make:validator <name> [--force] [--dry-run]',
    '  make:validation-schema <name> [--id=name]',
    '  make:validation-rule <name> [--id=name]',
    '  make:validation-story <name> --schema=name',
    '  bench [--loops=50000]', '',
  ].join('\n');
}

async function runCli(argv = process.argv.slice(2)) {
  const { params, options } = parseArgs(argv); const command = params.shift() || 'help'; let result;
  if (command === 'doctor' || command === 'validator:doctor') result = await doctor(options);
  else if (command === 'rules' || command === 'validator:rules') result = await rules(options);
  else if (command === 'explain' || command === 'validator:explain') result = await explain(params[0], options);
  else if (command === 'check-schema' || command === 'validator:check-schema') result = await checkSchema(params[0], options);
  else if (command === 'compatibility' || command === 'validator:compatibility') result = await compatibility(options);
  else if (command === 'parity' || command === 'validator:parity') result = await parity(params[0], options);
  else if (command === 'manifest:build' || command === 'validator:manifest:build') result = await manifestBuild(params[0], options);
  else if (command === 'manifest:verify' || command === 'validator:manifest:verify') result = await manifestVerify(options);
  else if (command === 'manifest:diff' || command === 'validator:manifest:diff') result = await manifestDiff(options);
  else if (command === 'studio:doctor' || command === 'validator:studio:doctor') result = await studioDoctor(options);
  else if (command === 'studio:serve' || command === 'validator:studio:serve') return await studioServe(options);
  else if (command === 'make:rule') result = await makeRule(params[0], options);
  else if (command === 'make:request') result = await makeRequest(params[0], options);
  else if (command === 'make:validator') result = await makeValidator(params[0], options);
  else if (command === 'make:validation-schema') result = await makeValidationSchema(params[0], options);
  else if (command === 'make:validation-rule') result = await makeValidationRule(params[0], options);
  else if (command === 'make:validation-story') result = await makeValidationStory(params[0], options);
  else if (command === 'bench' || command === 'validator:bench') result = await bench(options);
  else { print(usage(), false); return 0; }
  print(result, bool(options.json));
  return result?.ok === false ? 1 : 0;
}

module.exports = {
  runCli, doctor, rules, explain, checkSchema,
  makeRule, makeRequest, makeValidator,
  makeValidationSchema, makeValidationRule, makeValidationStory,
  compatibility, parity, manifestBuild, manifestVerify, manifestDiff,
  studioDoctor, studioServe, bench, parseArgs, loadSchema, loadData,
};
