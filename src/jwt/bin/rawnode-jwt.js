#!/usr/bin/env node
'use strict';

import { JwtRuntime } from '../src/jwt/runtime/JwtRuntime.js';
import { JwtDoctor } from '../src/jwt/diagnostics/JwtDoctor.js';
import { inspectToken } from '../src/jwt/utils/inspect.js';
import {
  generateJwtKey,
  generateJwtSecret,
  persistEnvironmentSecret,
  persistGeneratedKey,
  readKeyInput,
  safeKeyDescription,
} from '../src/jwt/console/helpers.js';
import jwtConfig from '../config/jwt.js';

function parse(argv) {
  const args = [];
  const options = Object.create(null);
  for (let index = 0; index < argv.length; index++) {
    const value = argv[index];
    if (!value.startsWith('--')) { args.push(value); continue; }
    const equal = value.indexOf('=');
    if (equal !== -1) { options[value.slice(2, equal)] = value.slice(equal + 1); continue; }
    const name = value.slice(2);
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith('--')) { options[name] = next; index++; }
    else options[name] = true;
  }
  return { args, options };
}
function bool(value, fallback = false) {
  if (value == null || value === '') return fallback;
  if (value === true || value === false) return value;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
}
function output(value) { process.stdout.write(`${JSON.stringify(value, null, 2)}\n`); }
function usage() {
  process.stdout.write([
    'RawNode JWT enterprise CLI',
    '',
    '  rawnode-jwt doctor',
    '  rawnode-jwt secret:generate [bytes] [--encoding base64|base64url|hex] [--reveal]',
    '  rawnode-jwt secret:generate 32 --env-file .env --name JWT_SECRET',
    '  rawnode-jwt key:generate [HS256|RS256|ES256|Ed25519] --out storage/keys [--reveal]',
    '  rawnode-jwt key:inspect <file:PATH|env:NAME|key>',
    '  rawnode-jwt token:inspect <jwt> [--compat]',
    '  rawnode-jwt bench [--iterations 10000]',
    '',
  ].join('\n'));
}

const { args, options } = parse(process.argv.slice(2));
const command = args.shift();

try {
  if (!command || command === 'help' || bool(options.help)) usage();
  else if (command === 'doctor') {
    const runtime = new JwtRuntime({
      compatibility: jwtConfig.profile,
      key: jwtConfig.secret,
      sign: jwtConfig.sign,
      verify: jwtConfig.verify,
      policies: jwtConfig.policies,
      metrics: false,
      audit: { historyLimit: 0, diagnostics: false },
    });
    output(new JwtDoctor({ runtime, config: jwtConfig }).run());
    await runtime.close();
  } else if (command === 'secret:generate') {
    const bytes = Number(args[0] || options.bytes || 32);
    const generated = await generateJwtSecret({
      bytes,
      encoding: options.encoding || 'base64',
      prefix: bool(options.prefix, true),
    });
    const reveal = bool(options.reveal, false);
    const valueOnly = bool(options['value-only'] ?? options.valueOnly, false);
    if (valueOnly && !reveal) throw new Error('--value-only requires --reveal');

    const name = String(options.name || options.env || 'JWT_SECRET').trim();
    const envFile = options['env-file'] || options.envFile || options['write-env'] || options.writeEnv;
    const persisted = envFile
      ? await persistEnvironmentSecret(generated, envFile, { name, force: bool(options.force, false) })
      : null;

    if (!persisted && !reveal) {
      throw new Error('Use --env-file <path> to persist the secret or --reveal to print it');
    }

    if (valueOnly) process.stdout.write(`${generated.value}\n`);
    else output({
      type: generated.type,
      bytes: generated.bytes,
      encoding: generated.encoding,
      prefix: generated.prefix,
      fingerprint: generated.fingerprint,
      name,
      value: reveal ? generated.value : '[REDACTED]',
      environmentLine: reveal ? `${name}=${generated.value}` : undefined,
      persisted,
    });
  } else if (command === 'key:generate') {
    const algorithm = args[0] || options.algorithm || 'HS256';
    const generated = await generateJwtKey(algorithm, {
      kid: options.kid,
      bytes: Number(options.bytes) || undefined,
      encoding: options.encoding,
      prefix: bool(options.prefix, false),
      modulusLength: Number(options.bits) || undefined,
      passphrase: options.passphrase,
    });
    if (!options.out && !bool(options.reveal)) throw new Error('Use --out <directory> or --reveal to receive generated private material');
    output(options.out
      ? await persistGeneratedKey(generated, options.out, { reveal: bool(options.reveal), force: bool(options.force) })
      : generated);
  } else if (command === 'key:inspect') {
    output(safeKeyDescription(await readKeyInput(args[0])));
  } else if (command === 'token:inspect') {
    output({ warning: 'UNVERIFIED TOKEN DATA', ...inspectToken(args[0], { strict: !bool(options.compat) }) });
  } else if (command === 'bench') {
    const iterations = Math.max(1, Math.min(1_000_000, Number(options.iterations) || 10_000));
    const runtime = new JwtRuntime({ compatibility: 'strict', key: Buffer.alloc(32, 7), sign: { algorithm: 'HS256', algorithms: ['HS256'] }, verify: { algorithms: ['HS256'] }, metrics: false, audit: { historyLimit: 0, diagnostics: false } });
    const token = await runtime.sign({ sub: 'benchmark' });
    const start = performance.now();
    for (let index = 0; index < iterations; index++) await runtime.verify(token);
    const durationMs = performance.now() - start;
    output({ operation: 'verify', iterations, durationMs, operationsPerSecond: Math.round(iterations / durationMs * 1000) });
    await runtime.close();
  } else {
    throw new Error(`Unknown command: ${command}`);
  }
} catch (error) {
  process.stderr.write(`[rawnode-jwt] ${error?.stack || error}\n`);
  process.exitCode = 1;
}
