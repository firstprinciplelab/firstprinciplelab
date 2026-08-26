'use strict';

const { readFile, mkdir, writeFile, access } = require('node:fs/promises');
const { performance } = require('node:perf_hooks');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { ValidatorManager } = require('./ValidatorManager');
const { CompatibilityProbe } = require('./compatibility/CompatibilityProbe');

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

async function loadSchema(file) {
  if (!file) throw new Error('A schema file is required.');
  const absolute = path.resolve(process.cwd(), file);
  if (/\.json$/i.test(absolute)) return JSON.parse(await readFile(absolute, 'utf8'));
  const mod = await import(pathToFileURL(absolute).href);
  return mod.default || mod.schema || mod;
}

function print(value, json = false) {
  if (json || typeof value !== 'string') process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  else process.stdout.write(`${value}\n`);
}

async function doctor(options = {}) {
  const api = require('../index');
  const manager = new ValidatorManager({ profile: options.profile || 'enterprise', observability: { enabled: false } });
  const compatibility = new CompatibilityProbe(api).compare();
  const health = manager.healthSnapshot();
  await manager.close();
  return { ok: compatibility.ok && health.ok, compatibility, health, node: process.version, zeroDependencies: true };
}

async function rules(options = {}) {
  const manager = new ValidatorManager({ profile: options.profile || 'enterprise', observability: { enabled: false } });
  const list = manager.rules().map((rule) => ({ name: rule.name, aliases: rule.aliases, phase: rule.phase, kind: rule.kind, async: rule.async, workerSafe: rule.workerSafe, code: rule.code }));
  await manager.close();
  return list;
}

async function explain(file, options = {}) {
  const schema = await loadSchema(file);
  const manager = new ValidatorManager({ profile: options.profile || 'enterprise', observability: { enabled: false } });
  const out = manager.describe(schema);
  await manager.close();
  return out;
}

async function checkSchema(file, options = {}) {
  const schema = await loadSchema(file);
  const manager = new ValidatorManager({
    profile: options.profile || 'enterprise',
    observability: { enabled: false },
  });
  try {
    const compiled = manager.compile(schema);
    return {
      ok: true,
      schemaId: compiled.id,
      version: compiled.version,
      fields: compiled.fields.length,
      async: compiled.async,
      workerSafe: compiled.workerSafe,
      diagnostics: compiled.diagnostics,
    };
  } finally {
    await manager.close();
  }
}

function className(value, suffix = '') {
  const base = String(value || '')
    .split(/[\\/._\-\s:]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  if (!base) throw new Error('A generated class name is required.');
  return suffix && !base.endsWith(suffix) ? `${base}${suffix}` : base;
}

async function writeGenerated(file, source, options = {}) {
  const absolute = path.resolve(process.cwd(), file);
  await mkdir(path.dirname(absolute), { recursive: true });
  if (options.force !== true) {
    try {
      await access(absolute);
      throw Object.assign(new Error(`Refusing to overwrite existing file [${absolute}]. Use --force to replace it.`), {
        code: 'VALIDATOR_GENERATOR_FILE_EXISTS',
      });
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }
  await writeFile(absolute, source, 'utf8');
  return { ok: true, file: absolute };
}

async function makeRule(name, options = {}) {
  const ClassName = className(name, 'Rule');
  const directory = options.dir || 'app/Rules';
  const file = path.join(directory, `${ClassName}.js`);
  const source = `'use strict';\n\nexport default class ${ClassName} {\n  static name = '${ClassName.replace(/Rule$/, '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()}';\n  static async = false;\n  static workerSafe = true;\n  static code = '${ClassName.replace(/Rule$/, '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_INVALID';\n\n  validate(value, args, context) {\n    void args;\n    void context;\n    return value !== undefined;\n  }\n\n  message(field) {\n    return \`The field \${field} is invalid.\`;\n  }\n}\n`;
  return writeGenerated(file, source, { force: options.force === true });
}

async function makeRequest(name, options = {}) {
  const ClassName = className(name, 'Request');
  const directory = options.dir || 'app/Http/Requests';
  const file = path.join(directory, `${ClassName}.js`);
  const source = `'use strict';\n\nimport { FormRequest, Rule, Schema } from '#validator';\n\nexport default class ${ClassName} extends FormRequest {\n  authorize() {\n    return true;\n  }\n\n  rules() {\n    return Schema.object({\n      // name: Rule.string().required().trim().minLength(2),\n    }).stripUnknown();\n  }\n}\n`;
  return writeGenerated(file, source, { force: options.force === true });
}

async function makeValidator(name, options = {}) {
  const ClassName = className(name, 'Validator');
  const directory = options.dir || 'app/Validators';
  const file = path.join(directory, `${ClassName}.js`);
  const source = `'use strict';\n\nimport { Schema, Rule } from '#validator';\n\nexport const ${ClassName} = Schema.object({\n  // name: Rule.string().required().trim(),\n}).stripUnknown().id('${ClassName}');\n\nexport default ${ClassName};\n`;
  return writeGenerated(file, source, { force: options.force === true });
}

async function bench(options = {}) {
  const loops = Math.max(1, Number(options.loops || 50_000));
  const manager = new ValidatorManager({ profile: options.profile || 'strict', observability: { enabled: false }, unknownKeys: 'strip' });
  const validator = manager.make({
    username: 'required|string|minLength:3|maxLength:64',
    email: 'required|string|email',
    age: 'number|min:18|max:120',
  });
  const data = { username: 'rawnode', email: 'hello@rawnode.org', age: 30 };
  for (let index = 0; index < 1000; index++) validator.validate(data);
  const started = performance.now();
  for (let index = 0; index < loops; index++) validator.validate(data);
  const durationMs = performance.now() - started;
  await manager.close();
  return { loops, durationMs, operationsPerSecond: loops / (durationMs / 1000), microsecondsPerValidation: durationMs * 1000 / loops };
}

async function runCli(argv = process.argv.slice(2)) {
  const { params, options } = parseArgs(argv);
  const command = params.shift() || 'help';
  let result;
  if (command === 'doctor' || command === 'validator:doctor') result = await doctor(options);
  else if (command === 'rules' || command === 'validator:rules') result = await rules(options);
  else if (command === 'explain' || command === 'validator:explain') result = await explain(params[0], options);
  else if (command === 'check-schema' || command === 'validator:check-schema') result = await checkSchema(params[0], options);
  else if (command === 'make:rule') result = await makeRule(params[0], options);
  else if (command === 'make:request') result = await makeRequest(params[0], options);
  else if (command === 'make:validator') result = await makeValidator(params[0], options);
  else if (command === 'bench' || command === 'validator:bench') result = await bench(options);
  else {
    print('RawNode Validator CLI\n\nCommands:\n  doctor [--profile=enterprise]\n  rules [--profile=enterprise]\n  explain <schema.js|schema.json>\n  check-schema <schema.js|schema.json>\n  make:rule <name> [--dir=app/Rules] [--force]\n  make:request <name> [--dir=app/Http/Requests] [--force]\n  make:validator <name> [--dir=app/Validators] [--force]\n  bench [--loops=50000]', false);
    return 0;
  }
  print(result, options.json === true);
  return result?.ok === false ? 1 : 0;
}

module.exports = {
  runCli,
  doctor,
  rules,
  explain,
  checkSchema,
  makeRule,
  makeRequest,
  makeValidator,
  bench,
  parseArgs,
};
