'use strict';

import { access, readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createConfig } from '../../submodules/core/index.js';
import { comparePublicSurface, describePublicSurface, V1_COMPATIBILITY_MANIFEST } from '../../public/surface.js';
import { resolveCompatibilityProfile } from '../compatibility/CompatibilityProfile.js';
import { auditEnvFile, sanitizeEnvText, schemaFromEnvAudit, compareEnvParsers } from '../env/EnvAudit.js';
import { SchemaRegistry } from '../schema/SchemaRegistry.js';
import { generateTypeDeclarations } from '../schema/TypeGenerator.js';
import { PatchKeyRing, createPatchEnvelope } from '../security/PatchKeyRing.js';
import { LastKnownGoodStore } from '../storage/LastKnownGoodStore.js';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function parse(argv) {
  const args = [];
  const options = Object.create(null);
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value.startsWith('--')) { args.push(value); continue; }
    const equal = value.indexOf('=');
    if (equal !== -1) { options[value.slice(2, equal)] = value.slice(equal + 1); continue; }
    const name = value.slice(2);
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith('--')) { options[name] = next; index += 1; }
    else options[name] = true;
  }
  return { args, options };
}

function bool(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (value === true || value === false) return value;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off', 'disabled'].includes(normalized)) return false;
  return fallback;
}

function integer(value, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

function output(value, options = {}) {
  const json = bool(options.json, false);
  if (typeof value === 'string' && !json) {
    process.stdout.write(`${value}${value.endsWith('\n') ? '' : '\n'}`);
    return;
  }
  process.stdout.write(`${JSON.stringify(value, null, json ? 2 : 2)}\n`);
}

function usage() {
  return [
    'RawNode Config enterprise CLI',
    '',
    'Diagnostics',
    '  rawnode-config doctor [--env .env] [--profile production] [--json]',
    '  rawnode-config surface [--json]',
    '  rawnode-config bench [--iterations 500000] [--keys 1000] [--json]',
    '',
    'Environment',
    '  rawnode-config env:audit [file] [--production] [--assume-shared] [--json]',
    '  rawnode-config env:sanitize [file] --out .env.enterprise.example [--dedupe]',
    '  rawnode-config env:schema [file] --out config/env.enterprise.schema.json [--production]',
    '',
    'Schemas and snapshots',
    '  rawnode-config schema:types <schema.json> [--namespace app] --out types/config.generated.d.ts',
    '  rawnode-config snapshot [--root .] [--env production] [--out config/.compiled-snapshot.mjs]',
    '  rawnode-config snapshot:verify <artifact> [--hmac-key <key>] [--require-hmac]',
    '',
    'Signed control-plane patches',
    '  rawnode-config patch:sign <operations.json> --hmac-key <key> [--kid <id>] [--out patch.json]',
    '  rawnode-config patch:verify <patch.json> --hmac-key <key> [--kid <id>]',
    '',
    'Aliases: create-snapshot, snapshot:build, config:doctor, env:doctor',
    '',
  ].join('\n');
}

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

async function atomicWrite(file, content, options = {}) {
  const target = path.resolve(file);
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, content, { encoding: 'utf8', mode: options.mode ?? 0o644 });
  await rename(temporary, target);
  return target;
}

function runChild(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd || process.cwd(),
      env: { ...process.env, ...(options.env || {}) },
      stdio: options.stdio || 'inherit',
    });
    child.once('error', reject);
    child.once('close', (code, signal) => {
      if (signal) reject(new Error(`${command} terminated by ${signal}`));
      else resolve(code ?? 1);
    });
  });
}

function nodeVersionSupported(version = process.versions.node) {
  const [major, minor] = String(version).split('.').map(Number);
  return major > 20 || (major === 20 && minor >= 19);
}

function summarizeAudit(audit) {
  if (!audit) return null;
  return {
    ok: audit.ok,
    source: audit.source,
    lineCount: audit.lineCount,
    assignments: audit.assignments,
    uniqueKeys: audit.uniqueKeys,
    duplicateCount: audit.duplicateCount,
    malformedCount: audit.malformed?.length || 0,
    unresolvedReferenceCount: audit.unresolvedReferences?.length || 0,
    sensitiveKeyCount: audit.sensitiveKeyCount,
    literalSecretCount: audit.literalSecretCount,
    emptySecretCount: audit.emptySecretCount,
    counts: audit.counts,
    duplicates: audit.duplicates,
    diagnostics: audit.diagnostics,
  };
}

async function doctor(options) {
  const packageJson = JSON.parse(await readFile(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'));
  const profile = resolveCompatibilityProfile(options.profile || process.env.RAWNODE_CONFIG_PROFILE || 'compat');
  const production = bool(options.production, profile.name === 'production');
  const envPath = path.resolve(options.env || options.file || '.env');
  let envAudit = null;
  let parserParity = null;
  if (await exists(envPath)) {
    const text = await readFile(envPath, 'utf8');
    envAudit = await auditEnvFile(envPath, {
      production,
      assumeShared: bool(options['assume-shared'], false),
      duplicatePolicy: production ? 'reject' : 'warn',
    });
    parserParity = compareEnvParsers(text);
  }

  const isolated = createConfig({ profile: 'compat', enterprise: { lastKnownGood: false } });
  let surface;
  try {
    surface = comparePublicSurface(isolated, V1_COMPATIBILITY_MANIFEST);
  } finally { await isolated.close(); }

  const dependencyGroups = ['dependencies', 'optionalDependencies', 'peerDependencies'];
  const dependencyViolations = dependencyGroups.filter((group) => Object.keys(packageJson[group] || {}).length > 0);
  const checks = [
    { name: 'node-version', ok: nodeVersionSupported(), details: { current: process.versions.node, required: packageJson.engines?.node || '>=20.19.0' } },
    { name: 'zero-dependencies', ok: dependencyViolations.length === 0, details: { violations: dependencyViolations } },
    { name: 'public-surface', ok: surface.ok, details: surface },
    { name: 'profile', ok: true, details: { name: profile.name, freezeSnapshots: profile.freezeSnapshots, signedPatches: profile.requireSignedPatches } },
    { name: 'env-file', ok: !envAudit || envAudit.counts.errors === 0, skipped: !envAudit, details: summarizeAudit(envAudit) },
    { name: 'env-parser-parity', ok: !parserParity || parserParity.ok, skipped: !parserParity, details: parserParity },
    {
      name: 'production-patch-signing',
      ok: !production || Boolean(process.env.RAWNODE_CONFIG_PATCH_HMAC_KEY || process.env.RAWNODE_CONFIG_PATCH_PUBLIC_KEY),
      skipped: !production,
      details: { configured: Boolean(process.env.RAWNODE_CONFIG_PATCH_HMAC_KEY || process.env.RAWNODE_CONFIG_PATCH_PUBLIC_KEY) },
    },
    {
      name: 'production-lkg-signing',
      ok: !production || Boolean(process.env.RAWNODE_CONFIG_LKG_HMAC_KEY || process.env.RAWNODE_CONFIG_SNAPSHOT_HMAC_KEY),
      skipped: !production,
      details: { configured: Boolean(process.env.RAWNODE_CONFIG_LKG_HMAC_KEY || process.env.RAWNODE_CONFIG_SNAPSHOT_HMAC_KEY) },
    },
  ];

  const failed = checks.filter((check) => check.ok === false);
  return {
    schemaVersion: 1,
    ok: failed.length === 0,
    package: { name: packageJson.name, version: packageJson.version },
    runtime: { node: process.versions.node, platform: process.platform, architecture: process.arch },
    profile: profile.name,
    production,
    checks,
    failed: failed.map((check) => check.name),
  };
}

async function buildSnapshot(options) {
  const script = path.join(PACKAGE_ROOT, 'scripts/generate-snapshot.js');
  const args = [script];
  const mappings = {
    root: options.root || process.cwd(),
    env: options.env || process.env.APP_ENV || process.env.NODE_ENV || 'production',
    dirs: options.dirs,
    out: options.out,
    format: options.format,
    manifest: options.manifest,
    signature: options.signature,
    prefix: options.prefix,
    delim: options.delim,
  };
  for (const [name, value] of Object.entries(mappings)) if (value !== undefined) args.push(`--${name}`, String(value));
  for (const name of ['redact', 'overlay', 'strict', 'sign', 'filenameNamespace']) {
    if (options[name] !== undefined) args.push(`--${name}`, String(options[name]));
  }
  return runChild(process.execPath, args, { cwd: path.resolve(options.root || process.cwd()) });
}

async function generateTypesFromSchema(file, options) {
  if (!file) throw new Error('schema:types requires a schema JSON path');
  const schema = JSON.parse(await readFile(path.resolve(file), 'utf8'));
  const registry = new SchemaRegistry({ unknownKeys: options['unknown-keys'] || schema.unknownKeys || 'preserve' });
  if (schema.schemas && typeof schema.schemas === 'object') {
    for (const [namespace, definition] of Object.entries(schema.schemas)) registry.define(namespace, definition);
  } else registry.define(options.namespace || '', schema);
  const declarations = generateTypeDeclarations(registry, {
    rootName: options.name || options['root-name'] || 'RawNodeConfigShape',
    maxPaths: integer(options['max-paths'], 5000, 1),
    maxDepth: integer(options['max-depth'], 12, 1),
  });
  const target = path.resolve(options.out || 'types/config.generated.d.ts');
  await atomicWrite(target, declarations, { mode: 0o644 });
  return { ok: true, target, bytes: Buffer.byteLength(declarations), schemas: registry.entries().map((entry) => entry.namespace) };
}

async function benchmark(options) {
  const iterations = integer(options.iterations, 500_000, 1, 20_000_000);
  const keys = integer(options.keys, 1_000, 1, 100_000);
  const tree = { app: { name: 'RawNode', port: 3000 }, values: Object.create(null) };
  for (let index = 0; index < keys; index += 1) tree.values[`key${index}`] = index;
  const config = createConfig({ profile: 'compat', enterprise: { lastKnownGood: false } });
  try {
    config.loadSnapshot(tree, { profile: 'compat', watch: false, lastKnownGood: false });
    for (let index = 0; index < 25_000; index += 1) config.get(`values.key${index % keys}`);
    let checksum = 0;
    const startedAt = performance.now();
    for (let index = 0; index < iterations; index += 1) checksum += Number(config.get(`values.key${index % keys}`));
    const elapsedMs = performance.now() - startedAt;
    return {
      ok: true,
      scenario: 'cached-path-get',
      iterations,
      keys,
      elapsedMs: Number(elapsedMs.toFixed(3)),
      operationsPerSecond: Math.round(iterations / (elapsedMs / 1000)),
      nanosecondsPerOperation: Number(((elapsedMs * 1e6) / iterations).toFixed(2)),
      checksum,
      node: process.versions.node,
    };
  } finally { await config.close(); }
}

export async function runCli(argv = process.argv.slice(2)) {
  const { args, options } = parse(argv);
  const rawCommand = args.shift();
  const aliases = {
    'config:doctor': 'doctor',
    'env:doctor': 'env:audit',
    'create-snapshot': 'snapshot',
    'snapshot:build': 'snapshot',
  };
  const command = aliases[rawCommand] || rawCommand;
  if (!command || command === 'help' || bool(options.help)) { output(usage(), options); return 0; }

  if (command === 'doctor') {
    const report = await doctor(options);
    output(report, options);
    return report.ok ? 0 : 2;
  }

  if (command === 'surface') {
    const config = createConfig();
    try {
      const surface = describePublicSurface(config);
      const comparison = comparePublicSurface(config, V1_COMPATIBILITY_MANIFEST);
      output({ ok: comparison.ok, surface, compatibility: comparison }, options);
      return comparison.ok ? 0 : 2;
    } finally { await config.close(); }
  }

  if (command === 'bench') {
    output(await benchmark(options), options);
    return 0;
  }

  if (command === 'env:audit') {
    const file = path.resolve(args[0] || options.file || '.env');
    const production = bool(options.production, false);
    const report = await auditEnvFile(file, {
      production,
      assumeShared: bool(options['assume-shared'], false),
      duplicatePolicy: options['duplicate-policy'] || (production ? 'reject' : 'warn'),
    });
    output(report, options);
    return report.counts.errors > 0 ? 2 : 0;
  }

  if (command === 'env:sanitize') {
    const file = path.resolve(args[0] || options.file || '.env');
    const target = path.resolve(options.out || '.env.enterprise.example');
    const text = await readFile(file, 'utf8');
    const sanitized = sanitizeEnvText(text, {
      dedupe: bool(options.dedupe, true),
      preserveSecretReferences: bool(options['preserve-references'], true),
      preserveEmptySecrets: bool(options['preserve-empty'], true),
      redactAllLiterals: bool(options['redact-all'], false),
    });
    await atomicWrite(target, `${sanitized.replace(/\n?$/, '\n')}`, { mode: 0o644 });
    output({ ok: true, target }, options);
    return 0;
  }

  if (command === 'env:schema') {
    const file = path.resolve(args[0] || options.file || '.env');
    const target = path.resolve(options.out || 'config/env.enterprise.schema.json');
    const production = bool(options.production, false);
    const report = await auditEnvFile(file, { production });
    const schema = schemaFromEnvAudit(report, { production, unknownKeys: options['unknown-keys'] || 'warn' });
    await atomicWrite(target, `${JSON.stringify(schema, null, 2)}\n`, { mode: 0o644 });
    output({ ok: true, target, keys: report.uniqueKeys, required: schema.required.length }, options);
    return 0;
  }

  if (command === 'schema:types') {
    output(await generateTypesFromSchema(args[0], options), options);
    return 0;
  }

  if (command === 'snapshot') return buildSnapshot(options);

  if (command === 'snapshot:verify') {
    const file = args[0];
    if (!file) throw new Error('snapshot:verify requires an artifact path');
    const store = new LastKnownGoodStore({ path: file, hmacKey: options['hmac-key'] || process.env.RAWNODE_CONFIG_SNAPSHOT_HMAC_KEY || process.env.RAWNODE_CONFIG_LKG_HMAC_KEY });
    const result = store.verify(JSON.parse(await readFile(path.resolve(file), 'utf8')), { requireHmac: bool(options['require-hmac'], false) });
    output(result, options);
    return result.ok ? 0 : 2;
  }

  if (command === 'patch:sign') {
    const file = args[0];
    if (!file) throw new Error('patch:sign requires an operations JSON path');
    const hmacKey = options['hmac-key'] || process.env.RAWNODE_CONFIG_PATCH_HMAC_KEY;
    const privateKey = options['private-key'] ? await readFile(path.resolve(options['private-key']), 'utf8') : undefined;
    if (!hmacKey && !privateKey) throw new Error('--hmac-key, --private-key, or RAWNODE_CONFIG_PATCH_HMAC_KEY is required');
    const input = JSON.parse(await readFile(path.resolve(file), 'utf8'));
    const ring = new PatchKeyRing({ hmacKey, privateKey, kid: options.kid || 'primary' });
    const envelope = createPatchEnvelope({
      ...input,
      operations: Array.isArray(input) ? input : input.operations,
      environment: options.env || input.environment || process.env.APP_ENV || process.env.NODE_ENV,
      application: options.app || input.application || process.env.APP_NAME,
      actor: options.actor || input.actor || process.env.USER,
      reason: options.reason || input.reason,
      ticket: options.ticket || input.ticket,
      baseVersion: options['base-version'] == null ? input.baseVersion : Number(options['base-version']),
      baseHash: options['base-hash'] || input.baseHash,
      sequence: options.sequence == null ? input.sequence : Number(options.sequence),
    });
    envelope.signature = ring.sign(envelope);
    if (options.out) await atomicWrite(options.out, `${JSON.stringify(envelope, null, 2)}\n`, { mode: 0o600 });
    output(options.out ? { ok: true, target: path.resolve(options.out), id: envelope.id, kid: envelope.signature.kid } : envelope, options);
    return 0;
  }

  if (command === 'patch:verify') {
    const file = args[0];
    if (!file) throw new Error('patch:verify requires a patch JSON path');
    const envelope = JSON.parse(await readFile(path.resolve(file), 'utf8'));
    const hmacKey = options['hmac-key'] || process.env.RAWNODE_CONFIG_PATCH_HMAC_KEY;
    const publicKey = options['public-key'] ? await readFile(path.resolve(options['public-key']), 'utf8') : undefined;
    if (!hmacKey && !publicKey) throw new Error('--hmac-key, --public-key, or RAWNODE_CONFIG_PATCH_HMAC_KEY is required');
    const ring = new PatchKeyRing({ hmacKey, publicKey, kid: options.kid || envelope.signature?.kid || 'primary' });
    const result = ring.verify(envelope, { required: true });
    output(result, options);
    return result.ok ? 0 : 2;
  }

  throw new Error(`Unknown command: ${rawCommand}`);
}

export default runCli;
