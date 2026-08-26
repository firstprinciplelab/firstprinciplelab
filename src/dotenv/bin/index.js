#!/usr/bin/env node

// RawNode dotenv enterprise CLI (zero external dependencies)

'use strict';

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import http from 'node:http';
import crypto from 'node:crypto';

import {
  Dotenv,
  classifyKey,
  diffSnapshots,
  maskConfig,
  validateEnterprisePolicy,
} from '../src/index.js';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const BOOTSTRAP_ENV_RE = /^(?:export\s+)?(DOTENV_ENV|APP_ENV|NODE_ENV)\s*=\s*(.*)$/;

function parseArgs(rawArgs, cmdDef = {}) {
  const opts = {};
  const params = [];
  for (let index = 0; index < rawArgs.length; index++) {
    const arg = rawArgs[index];
    if (!arg.startsWith('--')) {
      params.push(arg);
      continue;
    }

    const equals = arg.indexOf('=');
    if (equals !== -1) {
      opts[arg.slice(2, equals)] = arg.slice(equals + 1);
      continue;
    }

    const name = arg.slice(2);
    const next = rawArgs[index + 1];
    if (next !== undefined && !next.startsWith('--')) {
      opts[name] = next;
      index++;
    } else {
      opts[name] = true;
    }
  }

  const required = cmdDef.args?.length || 0;
  while (params.length < required) params.push(undefined);
  return { params, opts };
}

function optionBool(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (value === undefined || value === null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function listOption(value, fallback = []) {
  if (Array.isArray(value)) return value.map(String).map((item) => item.trim()).filter(Boolean);
  if (value === undefined || value === null || value === '') return [...fallback];
  return String(value).split(',').map((item) => item.trim()).filter(Boolean);
}

function reveal(opts = {}) {
  return opts.reveal === true || opts.raw === true || opts.unsafe === true;
}

function writeJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function printConfig(map, opts = {}) {
  writeJson(reveal(opts) ? map : maskConfig(map));
}

function parseBootstrapScalar(value) {
  let output = String(value || '').trim();
  const quote = output[0];
  if ((quote === '"' || quote === "'") && output.endsWith(quote)) return output.slice(1, -1);
  const comment = output.indexOf(' #');
  if (comment !== -1) output = output.slice(0, comment).trim();
  return output;
}

async function readBootstrapEnvironment(file) {
  try {
    const raw = await fsp.readFile(file, 'utf8');
    const values = {};
    for (const line of raw.split(/\r\n|\n|\r/)) {
      const match = line.trim().match(BOOTSTRAP_ENV_RE);
      if (match) values[match[1]] = parseBootstrapScalar(match[2]);
    }
    return values.DOTENV_ENV || values.APP_ENV || values.NODE_ENV || null;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

function resolveSpec(input, opts = {}) {
  const raw = input || opts.file || opts.root || '.env';
  const absolute = path.resolve(process.cwd(), raw);
  const isDirectory = (() => {
    try { return fs.statSync(absolute).isDirectory(); } catch { return raw.endsWith(path.sep); }
  })();
  const root = path.resolve(opts.root || (isDirectory ? absolute : path.dirname(absolute)));
  const baseFile = isDirectory ? path.join(root, '.env') : absolute;
  return { root, baseFile };
}

async function loadSchema(schemaPath) {
  if (!schemaPath) return null;
  const raw = await fsp.readFile(path.resolve(process.cwd(), schemaPath), 'utf8');
  return JSON.parse(raw);
}

async function sourceOptions(input, opts = {}, extra = {}) {
  const { root, baseFile } = resolveSpec(input, opts);
  const detectedEnv = await readBootstrapEnvironment(baseFile);
  const env = String(opts.env || process.env.DOTENV_ENV || process.env.APP_ENV || process.env.NODE_ENV || detectedEnv || 'development').trim();
  const fragmentDirectory = path.resolve(root, opts['fragment-directory'] || opts.fragmentsDir || '.env.d');
  const environmentDirectory = path.resolve(root, opts['environment-directory'] || '.env.environments');
  const autoLayered = fs.existsSync(fragmentDirectory) || fs.existsSync(environmentDirectory);
  const layered = optionBool(opts.layered, autoLayered);

  const secretOption = opts['secret-files'] ?? opts.secrets ?? opts['secret-file'];
  const secretFiles = secretOption === false || String(secretOption).toLowerCase() === 'false'
    ? []
    : listOption(secretOption, ['.env.secrets.local']).map((file) => path.resolve(root, file));

  return {
    root,
    path: baseFile,
    baseFile,
    env,
    layered,
    fragments: optionBool(opts.fragments, true),
    fragmentDirectory,
    environmentDirectory,
    envFile: opts['env-file'] === false || String(opts['env-file']).toLowerCase() === 'false'
      ? false
      : path.resolve(root, opts['env-file'] || path.join('.env.environments', `${env}.env`)),
    localFile: opts['local-file'] === false || String(opts['local-file']).toLowerCase() === 'false'
      ? false
      : path.resolve(root, opts['local-file'] || '.env.local'),
    envLocalFile: opts['env-local-file'] === false || String(opts['env-local-file']).toLowerCase() === 'false'
      ? false
      : path.resolve(root, opts['env-local-file'] || `.env.${env}.local`),
    secretFiles,
    processEnvPrecedence: extra.processEnvPrecedence ?? !optionBool(opts['no-process-env'], false),
    policyIncludesProcessEnv: extra.policyIncludesProcessEnv ?? true,
    sameFileDuplicatePolicy: opts['same-file-duplicate-policy'] || 'error',
    sameLayerDuplicatePolicy: opts['same-layer-duplicate-policy'] || (env === 'production' ? 'error' : 'warn'),
    duplicatePolicy: opts['duplicate-policy'] || (env === 'production' ? 'error' : 'warn'),
    missingFilePolicy: opts['missing-file-policy'] || 'ignore',
    protectedKeys: listOption(opts['protected-keys'], ['APP_ENV', 'NODE_ENV', 'DOTENV_*']),
    strictInterpolation: !optionBool(opts['allow-unresolved'], false),
    preserveUnresolved: optionBool(opts['preserve-unresolved'], false),
    unsetRemoved: true,
    enforceRoot: !optionBool(opts['allow-outside-root'], false),
    maxFragments: Number(opts['max-fragments'] || 256),
    maxFileBytes: opts['max-file-bytes'] || '16mb',
    maxLineBytes: opts['max-line-bytes'] || '1mb',
    maxInterpolationDepth: Number(opts['max-interpolation-depth'] || 64),
    debounceMs: Number(opts.debounce || opts.debounceMs || 150),
    persistent: !optionBool(opts['non-persistent'], false),
    production: opts.production === true || env === 'production' || env === 'prod',
  };
}

function assertLoad(result) {
  if (result?.error) throw result.error;
  if (result?.rejected || result?.errors?.length) {
    const error = result?.errors?.[0] || new Error('Environment snapshot was rejected.');
    error.diagnostics = result?.diagnostics || [];
    throw error;
  }
  return result;
}

async function loadConfiguration(input, opts = {}, extra = {}) {
  const schema = extra.schema ?? await loadSchema(opts.schema).catch(() => null);
  const options = await sourceOptions(input, opts, extra);
  const loader = new Dotenv({
    enableMetrics: extra.enableMetrics !== false,
    processEnvBaseline: extra.processEnvBaseline ?? process.env,
  });

  const result = options.layered
    ? await loader.configLayeredStream({
        ...options,
        schema,
        override: extra.override ?? true,
        enforcePolicy: extra.enforcePolicy ?? opts.enforce !== 'false',
      })
    : await loader.configStream({
        path: options.baseFile,
        schema,
        override: extra.override ?? true,
        enforcePolicy: extra.enforcePolicy ?? opts.enforce !== 'false',
      });

  return { loader, options, result: assertLoad(result), schema };
}

function ensureKeyCanReveal(key, opts = {}) {
  if (reveal(opts)) return;
  if (classifyKey(key) === 'secret') {
    throw new Error(`Key '${key}' is classified as secret. Re-run with --reveal to print it.`);
  }
}

function publicPlan(loader) {
  const plan = loader.sourcePlan?.();
  if (!plan) return null;
  return {
    version: plan.version,
    root: plan.root,
    env: plan.env,
    fingerprint: plan.fingerprint,
    sourceCount: plan.sources?.length || 0,
    missingCount: plan.missing?.length || 0,
    sources: (plan.sources || []).map((source) => ({
      id: source.id,
      role: source.role,
      priority: source.priority,
      relativePath: source.relativePath,
      encrypted: source.encrypted === true,
    })),
  };
}

async function lint(file, opts) {
  const schema = await loadSchema(opts.schema);
  if (!schema) throw new Error('--schema <schema-file> required');
  const { result } = await loadConfiguration(file, opts, { schema, override: false });
  writeJson({ ok: true, snapshot: result.snapshot?.health?.(), diagnostics: result.diagnostics || [] });
}

async function dump(file, opts) {
  const { result } = await loadConfiguration(file, opts);
  printConfig(result.parsed || {}, opts);
}

async function validate(example) {
  const loader = new Dotenv();
  const { error } = await loader.safeConfigAsync({ example });
  if (error) throw error;
  console.log('Example valid.');
}

async function getKey(key, opts) {
  if (!key) throw new Error('get <key> required');
  ensureKeyCanReveal(key, opts);
  const { loader } = await loadConfiguration(opts.file, opts, { enforcePolicy: false, override: false });
  const value = loader.get(key);
  if (value === undefined) throw new Error(`Key '${key}' not found.`);
  console.log(value);
}

async function setKey(key, value, opts = {}) {
  if (key === undefined || value === undefined) throw new Error('Usage: set <key> <value> [--file <path>]');
  const spec = resolveSpec(opts.file, opts);
  const modular = fs.existsSync(path.join(spec.root, '.env.d'));
  let filePath = opts.file ? path.resolve(process.cwd(), opts.file) : spec.baseFile;

  if (!opts.file && modular) {
    if (key === 'APP_ENV' || key === 'NODE_ENV' || key.startsWith('DOTENV_')) filePath = path.join(spec.root, '.env');
    else if (classifyKey(key) === 'secret') filePath = path.join(spec.root, '.env.secrets.local');
    else filePath = path.join(spec.root, '.env.local');
  }

  const loader = new Dotenv({ logger: console, debug: opts.debug === true });
  const result = await loader.configStream({ path: filePath, override: false, enforcePolicy: false });
  if (result.error && result.error.code !== 'ENOENT') throw result.error;
  if (result.error?.code === 'ENOENT') loader.currentConfig = {};

  loader.set(key, value);
  const { error } = await loader.saveStream({ path: filePath, mode: 0o600 });
  if (error) throw error;

  const shown = classifyKey(key) === 'secret' && !reveal(opts) ? '[redacted]' : value;
  console.log(`Set ${key}=${shown} (persisted atomically to ${filePath})`);
}

async function watchConfiguration(file, opts) {
  const { loader, options } = await loadConfiguration(file, opts, { override: true });
  console.log(`Watching ${options.layered ? 'layered source plan' : options.baseFile}, debounce ${options.debounceMs}ms`);
  loader.on('snapshotCommitted', ({ snapshot, diff }) => writeJson({ event: 'snapshotCommitted', snapshot, diff }));
  loader.on('reloadRejected', (payload) => writeJson({ event: 'reloadRejected', payload }));
  loader.on('watchError', ({ error, target }) => writeJson({ event: 'watchError', error: error?.message, target }));
  if (options.layered) await loader.watchLayeredStream(options);
  else loader.watchStream({ path: options.baseFile, debounceMs: options.debounceMs });
}

async function reloadFile(file, opts) {
  const { result } = await loadConfiguration(file, opts, { override: true });
  printConfig(result.parsed || {}, opts);
}

async function cascade(file, env, opts) {
  const base = resolveSpec(file, opts).baseFile;
  const loader = new Dotenv();
  const result = assertLoad(await loader.cascadeConfigStream({
    baseFile: base,
    env: env || opts.env || process.env.NODE_ENV,
    override: true,
    enforcePolicy: opts.enforce !== 'false',
  }));
  printConfig(result.parsed || {}, opts);
}

async function printMetrics(file, opts) {
  const { loader } = await loadConfiguration(file || opts.file, opts, { enforcePolicy: false });
  console.log(await loader.getMetrics());
}

async function safeConfig(example) {
  const loader = new Dotenv();
  const { error } = await loader.safeConfigAsync({ example });
  if (error) throw error;
  console.log('SafeConfig OK.');
}

async function listConfig(file, opts) {
  const { result } = await loadConfiguration(file || opts.file, opts, { enforcePolicy: false });
  const config = reveal(opts) ? result.parsed : maskConfig(result.parsed);
  for (const key of Object.keys(config).sort()) console.log(`${key}=${config[key]}`);
}

async function subscribeKey(key, opts) {
  if (!key) throw new Error('subscribe <key> required');
  ensureKeyCanReveal(key, opts);
  const { loader, options } = await loadConfiguration(opts.file, opts, { enforcePolicy: false });
  console.log(`Subscribed to ${key}. Waiting for changes...`);
  loader.subscribe(key, (value) => console.log(`${key} changed to ${value}`));
  if (options.layered) await loader.watchLayeredStream(options);
  else loader.watchStream({ path: options.baseFile, debounceMs: options.debounceMs });
}

async function doctor(file, opts) {
  const schema = await loadSchema(opts.schema).catch(() => null);
  const { loader, options, result } = await loadConfiguration(file || opts.file, opts, {
    schema,
    enforcePolicy: false,
    override: false,
  });
  const policy = await validateEnterprisePolicy(result.parsed || {}, {
    env: options.env,
    production: options.production,
    schema,
    files: result.sourceFiles || [options.baseFile],
    warnUnknown: opts['warn-unknown'] === true,
  });
  writeJson({
    ok: policy.ok,
    health: loader.health(),
    sourcePlan: publicPlan(loader),
    diagnostics: policy.diagnostics,
  });
  if (!policy.ok) process.exitCode = 2;
}

async function sources(file, opts) {
  const { loader } = await loadConfiguration(file || opts.file, opts, { enforcePolicy: false, override: false });
  writeJson(publicPlan(loader));
}

async function explainKey(key, opts) {
  if (!key) throw new Error('explain <key> required');
  const { loader } = await loadConfiguration(opts.file, opts, { enforcePolicy: false, override: false });
  const explanation = loader.explain(key);
  if (!explanation) throw new Error(`No provenance found for '${key}'.`);
  writeJson(explanation);
}

async function loadForComparison(spec, opts = {}) {
  return loadConfiguration(spec, { ...opts, enforce: 'false', 'no-process-env': true }, {
    processEnvBaseline: {},
    processEnvPrecedence: false,
    policyIncludesProcessEnv: false,
    enforcePolicy: false,
    enableMetrics: false,
    override: true,
  });
}

async function diffConfig(left, right, opts) {
  if (!right) throw new Error('diff <left-file-or-root> <right-file-or-root> required');
  const leftLoaded = await loadForComparison(left, { ...opts, root: undefined });
  const rightLoaded = await loadForComparison(right, { ...opts, root: undefined });
  const diff = diffSnapshots(leftLoaded.result.snapshot, rightLoaded.result.snapshot);
  const report = {
    equal: diff.changedKeys.length === 0,
    left: leftLoaded.result.snapshot.health(),
    right: rightLoaded.result.snapshot.health(),
    added: diff.added,
    changed: diff.changed,
    removed: diff.removed,
  };
  writeJson(report);
  if (!report.equal) process.exitCode = 2;
}

async function verifyConfig(left, right, opts) {
  await diffConfig(left, right, opts);
}

function authorized(req, token) {
  if (!token) return false;
  return (req.headers.authorization || '') === `Bearer ${token}`;
}

function sendJson(res, status, value) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(value));
}

async function serve(portArg, opts) {
  const port = Number.parseInt(portArg || opts.port || 8080, 10) || 8080;
  const host = opts.host || '127.0.0.1';
  const token = opts.token || process.env.DOTENV_ADMIN_TOKEN || null;
  const allowConfig = opts['allow-config'] === true;
  const publicMetrics = opts['public-metrics'] === true;
  const { loader } = await loadConfiguration(opts.file, opts, { enforcePolicy: false });
  const logs = [];
  loader.logger = {
    info: (message, meta = {}) => logs.push({ level: 'info', message, ...meta }),
    warn: (message, meta = {}) => logs.push({ level: 'warn', message, ...meta }),
    error: (message, meta = {}) => logs.push({ level: 'error', message, ...meta }),
  };

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || `${host}:${port}`}`);
      if (url.pathname === '/health') return sendJson(res, 200, loader.health());
      if (!publicMetrics && !authorized(req, token)) return sendJson(res, 401, { error: 'management token required' });
      if (url.pathname === '/metrics') {
        res.setHeader('content-type', 'text/plain; charset=utf-8');
        res.end(await loader.getMetrics());
        return;
      }
      if (!authorized(req, token)) return sendJson(res, 401, { error: 'management token required' });
      if (url.pathname === '/sources') return sendJson(res, 200, publicPlan(loader));
      if (url.pathname === '/config') {
        if (!allowConfig) return sendJson(res, 403, { error: 'config endpoint disabled; start with --allow-config to enable redacted output' });
        return sendJson(res, 200, reveal(opts) ? loader.currentConfig : maskConfig(loader.currentConfig));
      }
      if (url.pathname === '/logs') return sendJson(res, 200, logs.slice(-100).map((entry) => maskConfig(entry)));
      return sendJson(res, 404, { error: 'not_found' });
    } catch (error) {
      return sendJson(res, 500, { error: error.message });
    }
  });

  server.listen(port, host, () => {
    console.log(`Dotenv management server on http://${host}:${port}`);
    if (!token) console.warn('Set DOTENV_ADMIN_TOKEN or pass --token before using protected endpoints.');
  });
}

async function encryptFile(input, output, keyHex, opts) {
  if (!input || !output || !keyHex) throw new Error('encrypt <in> <out> <keyHex> required');
  const key = Buffer.from(keyHex, 'hex');
  if (key.length !== 32) throw new Error('keyHex must decode to exactly 32 bytes for AES-256-GCM');

  const maxBytes = Number(opts.maxBytes || opts['max-bytes'] || 8 * 1024 * 1024);
  const fileStat = await fsp.stat(input);
  if (fileStat.size > maxBytes) throw new Error(`Refusing to encrypt ${fileStat.size} bytes into inline envelope; max is ${maxBytes}`);

  const plaintext = await fsp.readFile(input);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  plaintext.fill(0);

  const envelope = [
    'dotenv+aesgcm:v1',
    `iv=${iv.toString('base64')}`,
    `tag=${tag.toString('base64')}`,
    `data=${ciphertext.toString('base64')}`,
  ].join(';');

  await fsp.writeFile(output, envelope, { mode: 0o600 });
  console.log(`Encrypted to ${output} using AES-256-GCM`);
}

async function interactive() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (question) => new Promise((resolve) => rl.question(question, resolve));
  console.log('Interactive mode. "exit" to quit.');
  while (true) {
    const line = (await ask('> ')).trim();
    if (line === 'exit') break;
    const [command, ...args] = line.split(/\s+/);
    await dispatchCommand(command, args);
  }
  rl.close();
}

function printHelp() {
  console.log(`Usage: dotenv-stream <command> [--flag value] [args...]

Layered loading is auto-detected when .env.d or .env.environments exists.

Commands:
  lint [file|root] --schema <file>          Validate the final layered snapshot
  dump [file|root] [--reveal]              Dump merged config, redacted by default
  validate <example-file>                  Validate .env.example
  get <key> [--file <file|root>]           Get a key; secrets require --reveal
  set <key> <value> [--file <path>]        Write atomically to the correct local layer
  watch [file|root] --debounce <ms>        Watch the complete source plan
  reload [file|root] [--reveal]            Force a transactional reload
  cascade [baseFile] [env]                 Legacy base + environment cascade
  doctor [file|root] [--schema <file>]     Health, source plan, and policy diagnostics
  sources [file|root]                      Show ordered sources without values
  explain <key> [--file <file|root>]       Show value provenance without its value
  diff <left> <right>                      Compare two snapshots without printing values
  verify <left> <right>                    Exit nonzero unless snapshots are identical
  metrics [file|root]                      Print Prometheus metrics
  safe <example>                           SafeConfig example validation
  list [file|root] [--reveal]              List config, redacted by default
  subscribe <key>                          Subscribe to a key and watch all layers
  serve [port] [--token x]                 Local management server
  encrypt <in> <out> <keyHex>              AES-256-GCM authenticated encryption
  interactive                              Interactive REPL mode
  help                                     Show this help
`);
}

const aliasMap = {
  l: 'lint', d: 'dump', v: 'validate', g: 'get', s: 'set', w: 'watch', r: 'reload',
  c: 'cascade', m: 'metrics', i: 'interactive', h: 'help', '?': 'help', cfg: 'dump',
  vld: 'validate', rl: 'reload', cs: 'cascade', mt: 'metrics', ls: 'list', sub: 'subscribe',
  srv: 'serve', enc: 'encrypt', sf: 'safe', doc: 'doctor', src: 'sources', exp: 'explain',
};

const commands = {
  lint: { fn: lint, args: ['file'] },
  dump: { fn: dump, args: ['file'] },
  validate: { fn: validate, args: ['example'] },
  get: { fn: getKey, args: ['key'] },
  set: { fn: setKey, args: ['key', 'value'] },
  watch: { fn: watchConfiguration, args: ['file'] },
  reload: { fn: reloadFile, args: ['file'] },
  cascade: { fn: cascade, args: ['file', 'env'] },
  doctor: { fn: doctor, args: ['file'] },
  sources: { fn: sources, args: ['file'] },
  explain: { fn: explainKey, args: ['key'] },
  diff: { fn: diffConfig, args: ['left', 'right'] },
  verify: { fn: verifyConfig, args: ['left', 'right'] },
  metrics: { fn: printMetrics, args: ['file'] },
  safe: { fn: safeConfig, args: ['example'] },
  list: { fn: listConfig, args: ['file'] },
  subscribe: { fn: subscribeKey, args: ['key'] },
  serve: { fn: serve, args: ['port'] },
  encrypt: { fn: encryptFile, args: ['in', 'out', 'keyHex'] },
  interactive: { fn: interactive },
  help: { fn: printHelp },
};

async function dispatchCommand(rawCommand, rawArgs) {
  const command = aliasMap[rawCommand] || rawCommand;
  const definition = commands[command] || commands.help;
  const { params, opts } = parseArgs(rawArgs, definition);
  await definition.fn(...params, opts);
}

const [rawCommand, ...rest] = process.argv.slice(2);

try {
  if (!rawCommand) printHelp();
  else await dispatchCommand(rawCommand, rest);
} catch (error) {
  console.error('Error:', error.message);
  if (Array.isArray(error.diagnostics) && error.diagnostics.length > 0) {
    writeJson({ diagnostics: error.diagnostics });
  }
  process.exitCode = 1;
}
