'use strict';

import { performance } from 'node:perf_hooks';
import { JwtDoctor } from '../diagnostics/JwtDoctor.js';
import { inspectToken } from '../utils/inspect.js';
import {
  generateJwtKey,
  generateJwtSecret,
  persistEnvironmentSecret,
  persistGeneratedKey,
  printResult,
  readKeyInput,
  safeKeyDescription,
  safeResolve,
} from './helpers.js';

class BaseCommand {
  constructor(app = null) {
    this.app = app;
    this.args = Object.create(null);
    this.flags = Object.create(null);
    this._parsedByFramework = false;
  }

  runtime() { return safeResolve(this.app, 'jwt.runtime', safeResolve(this.app, 'jwt')); }
  config() { return safeResolve(this.app, 'jwt.config', safeResolve(this.app, 'config', {})); }

  /**
   * Framework-neutral argument parser. RawNode Console calls parse(argv) before
   * handle(), while the standalone JWT CLI invokes handle() directly. Keeping
   * the parser here avoids a hard dependency on the framework Console package.
   */
  parse(inputArgs = []) {
    const signatureParts = String(this.signature || '').trim().split(/\s+/).filter(Boolean);
    const commandName = signatureParts[0] || '';
    if (!commandName || String(inputArgs?.[0] || '').toLowerCase() !== commandName.toLowerCase()) return false;

    this.args = Object.create(null);
    this.flags = Object.create(null);
    const positionals = [];

    for (let index = 1; index < inputArgs.length; index++) {
      const value = inputArgs[index];
      if (typeof value !== 'string' || !value) continue;

      if (value.startsWith('--')) {
        const raw = value.slice(2);
        if (!raw) continue;
        const equals = raw.indexOf('=');
        if (equals !== -1) {
          this.flags[raw.slice(0, equals)] = raw.slice(equals + 1);
          continue;
        }
        const next = inputArgs[index + 1];
        if (typeof next === 'string' && next && !next.startsWith('-')) {
          this.flags[raw] = next;
          index++;
        } else {
          this.flags[raw] = true;
        }
        continue;
      }

      if (value.startsWith('-') && value.length > 1) {
        for (const flag of value.slice(1)) this.flags[flag] = true;
        continue;
      }

      positionals.push(value);
    }

    let positionalIndex = 0;
    for (const part of signatureParts.slice(1)) {
      if (!part.startsWith('{') || !part.endsWith('}')) continue;
      const rawName = part.slice(1, -1);
      const name = rawName.replace(/[?*]$/, '');
      if (!name) continue;
      this.args[name] = positionals[positionalIndex++];
    }

    this._parsedByFramework = true;
    return true;
  }

  argument(name, fallback = undefined) {
    return Object.prototype.hasOwnProperty.call(this.args, name) ? this.args[name] : fallback;
  }

  option(name, fallback = undefined) {
    const normalized = String(name || '');
    const kebab = normalized.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
    const camel = normalized.replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
    for (const candidate of new Set([normalized, kebab, camel])) {
      if (Object.prototype.hasOwnProperty.call(this.flags, candidate)) return this.flags[candidate];
    }
    return fallback;
  }

  commandOptions(overrides = undefined) {
    const parsed = { ...this.flags };
    for (const [name, value] of Object.entries(this.flags)) {
      const camel = name.replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
      if (!Object.prototype.hasOwnProperty.call(parsed, camel)) parsed[camel] = value;
    }
    const supplied = overrides && typeof overrides === 'object' && !Array.isArray(overrides) ? overrides : {};
    const options = { ...parsed, ...supplied };

    // RawNode Kernel serializes returned values itself in JSON mode. Suppress
    // the command's own printer in that path to avoid duplicate output.
    if (this._parsedByFramework && (enabledOption(options.json, false) || enabledOption(options.quiet, false))) {
      options.silent = true;
    }
    return options;
  }
}

export class JwtDoctorCommand extends BaseCommand {
  signature = 'jwt:doctor';
  description = 'Audit JWT security, keys, policies, revocation, JWKS, and runtime readiness.';
  async handle(options = undefined) {
    options = this.commandOptions(options);
    const report = new JwtDoctor({ runtime: this.runtime(), config: safeResolve(this.app, 'jwt.config', {}), environment: options.environment }).run();
    printResult(report, options);
    if (!report.ok && options.fail === true) throw new Error('JWT doctor found critical issues');
    return report;
  }
}

export class JwtPolicyListCommand extends BaseCommand {
  signature = 'jwt:policy:list';
  description = 'List compiled JWT token-purpose policies.';
  async handle(options = undefined) {
    options = this.commandOptions(options);
    const runtime = this.runtime();
    const value = runtime?.policies?.snapshot?.() || {};
    return printResult(value, options);
  }
}

export class JwtKeyGenerateCommand extends BaseCommand {
  signature = 'jwt:key:generate {algorithm?}';
  description = 'Generate HMAC, RSA, EC, Ed25519, or Ed448 JWT key material.';
  async handle(algorithm = undefined, options = undefined) {
    if (algorithm && typeof algorithm === 'object' && !Array.isArray(algorithm)) { options = algorithm; algorithm = undefined; }
    options = this.commandOptions(options);
    algorithm = algorithm || this.argument('algorithm') || options.algorithm || 'HS256';
    const generated = await generateJwtKey(algorithm, options);
    const value = options.out
      ? await persistGeneratedKey(generated, options.out, options)
      : { ...generated, privateKey: options.reveal === true ? generated.privateKey : generated.privateKey ? '[REDACTED]' : undefined, secret: options.reveal === true ? generated.secret : generated.secret ? '[REDACTED]' : undefined };
    return printResult(value, options);
  }
}

function enabledOption(value, fallback = false) {
  if (value == null || value === '') return fallback;
  if (value === true || value === false) return value;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
}

export class JwtSecretGenerateCommand extends BaseCommand {
  signature = 'jwt:secret:generate {bytes?}';
  description = 'Generate an env-safe cryptographic secret and optionally write it atomically to an env file.';

  async handle(bytes = undefined, options = undefined) {
    if (bytes && typeof bytes === 'object' && !Array.isArray(bytes)) {
      options = bytes;
      bytes = undefined;
    }
    options = this.commandOptions(options);
    bytes = options.bytes ?? bytes ?? this.argument('bytes') ?? 32;

    const reveal = enabledOption(options.reveal, false);
    const valueOnly = enabledOption(options.valueOnly ?? options['value-only'], false);
    if (valueOnly && !reveal) throw new Error('--value-only requires --reveal');

    const generated = await generateJwtSecret({
      bytes: options.bytes ?? bytes,
      encoding: options.encoding || 'base64',
      prefix: enabledOption(options.prefix, true),
    });

    const name = String(options.name || options.env || 'JWT_SECRET').trim();
    const envFile = options.envFile
      || options['env-file']
      || options.writeEnv
      || options['write-env']
      || null;

    const persisted = envFile
      ? await persistEnvironmentSecret(generated, envFile, {
          name,
          force: enabledOption(options.force, false),
        })
      : null;

    if (valueOnly) {
      return printResult(generated.value, { ...options, json: false });
    }

    const value = {
      type: generated.type,
      bytes: generated.bytes,
      encoding: generated.encoding,
      prefix: generated.prefix,
      fingerprint: generated.fingerprint,
      name,
      value: reveal ? generated.value : '[REDACTED]',
      environmentLine: reveal ? `${name}=${generated.value}` : undefined,
      persisted,
      hint: !reveal && !persisted
        ? 'Use --reveal to print the secret or --env-file=.env to persist it without exposing it.'
        : undefined,
    };

    return printResult(value, options);
  }
}

export class JwtKeyInspectCommand extends BaseCommand {
  signature = 'jwt:key:inspect {key}';
  description = 'Classify JWT key material without printing secrets or private bytes.';
  async handle(input = undefined, options = undefined) {
    if (input && typeof input === 'object' && !Array.isArray(input)) { options = input; input = undefined; }
    options = this.commandOptions(options);
    input = input ?? this.argument('key') ?? options.key;
    const value = safeKeyDescription(await readKeyInput(input));
    return printResult(value, options);
  }
}

export class JwtKeyRotateCommand extends BaseCommand {
  signature = 'jwt:key:rotate {kid} {key} {algorithm?}';
  description = 'Rotate a KeyRing primary while retaining the previous key for verification.';
  async handle(kid = undefined, keyInput = undefined, algorithm = undefined, options = undefined) {
    if (kid && typeof kid === 'object' && !Array.isArray(kid)) { options = kid; kid = undefined; }
    options = this.commandOptions(options);
    kid = kid ?? this.argument('kid') ?? options.kid;
    keyInput = keyInput ?? this.argument('key') ?? options.key;
    algorithm = algorithm || this.argument('algorithm') || options.algorithm || 'HS256';
    const runtime = this.runtime();
    if (!runtime?.keyRing) throw new Error('JWT runtime has no KeyRing');
    const material = await readKeyInput(keyInput);
    runtime.keyRing.rotate({ id: kid, kid, material, algorithms: [algorithm], purposes: options.purpose ? [options.purpose] : [] }, { verifyFor: Number(options.verifyFor) || 3600, replace: options.replace === true });
    return printResult(runtime.keyRing.snapshot(), options);
  }
}

export class JwtJwksShowCommand extends BaseCommand {
  signature = 'jwt:jwks:show';
  description = 'Publish the active public KeyRing as JWKS.';
  async handle(options = undefined) {
    options = this.commandOptions(options);
    const runtime = this.runtime();
    if (!runtime?.keyRing) throw new Error('JWT runtime has no KeyRing');
    return printResult(await runtime.keyRing.publishJwks({ failFast: enabledOption(options.failFast ?? options['fail-fast'], false) }), options);
  }
}

export class JwtJwksWarmCommand extends BaseCommand {
  signature = 'jwt:jwks:warm';
  description = 'Warm configured KeyRing and remote JWKS resources.';
  async handle(options = undefined) {
    options = this.commandOptions(options);
    return printResult(await this.runtime()?.warmup?.({ failFast: enabledOption(options.failFast ?? options['fail-fast'], false) }), options);
  }
}

export class JwtTokenInspectCommand extends BaseCommand {
  signature = 'jwt:token:inspect {token}';
  description = 'Inspect an unverified compact JWT with explicit trust labeling.';
  async handle(token = undefined, options = undefined) {
    if (token && typeof token === 'object' && !Array.isArray(token)) { options = token; token = undefined; }
    options = this.commandOptions(options);
    token = token ?? this.argument('token') ?? options.token;
    const value = inspectToken(token, { strict: options.strict !== false });
    return printResult({ warning: 'UNVERIFIED TOKEN DATA', ...value }, options);
  }
}

export class JwtTokenRevokeCommand extends BaseCommand {
  signature = 'jwt:token:revoke {token}';
  description = 'Persist token revocation through the configured RevocationManager.';
  async handle(token = undefined, options = undefined) {
    if (token && typeof token === 'object' && !Array.isArray(token)) { options = token; token = undefined; }
    options = this.commandOptions(options);
    token = token ?? this.argument('token') ?? options.token;
    const runtime = this.runtime();
    if (!runtime?.revocation) throw new Error('JWT revocation is not configured');
    const complete = await runtime.verify(token, { returnMetadata: true, ignoreExpiration: options.ignoreExpiration === true });
    const revoked = await runtime.revocation.revoke({ token, payload: complete.payload, header: complete.header }, options);
    return printResult({ revoked }, options);
  }
}

export class JwtBenchCommand extends BaseCommand {
  signature = 'jwt:bench';
  description = 'Run the zero-dependency JWT sign/verify microbenchmark.';
  async handle(options = undefined) {
    options = this.commandOptions(options);
    const runtime = this.runtime();
    if (!runtime) throw new Error('JWT runtime is not available');
    const iterations = Math.max(1, Math.min(1_000_000, Number(options.iterations) || 10_000));
    const token = await runtime.sign({ sub: 'benchmark' });
    const started = performance.now();
    for (let index = 0; index < iterations; index++) await runtime.verify(token);
    const durationMs = performance.now() - started;
    return printResult({ iterations, durationMs, operationsPerSecond: Math.round(iterations / durationMs * 1000), operation: 'verify' }, options);
  }
}

export const JWT_COMMANDS = Object.freeze([
  JwtDoctorCommand,
  JwtPolicyListCommand,
  JwtKeyGenerateCommand,
  JwtSecretGenerateCommand,
  JwtKeyInspectCommand,
  JwtKeyRotateCommand,
  JwtJwksShowCommand,
  JwtJwksWarmCommand,
  JwtTokenInspectCommand,
  JwtTokenRevokeCommand,
  JwtBenchCommand,
]);
