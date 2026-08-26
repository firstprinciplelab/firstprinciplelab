#!/usr/bin/env node
'use strict';

import defaultConfig from '../config/session.js';
import {
  MemoryStore,
  SessionConfiguration,
  SessionDoctorCommand,
  SessionManager,
  SessionBenchmarkCommand,
  validateSessionSecrets,
} from '../src/session/index.js';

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

function bool(value) {
  return value === true || ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}
function output(value) { process.stdout.write(`${JSON.stringify(value, null, 2)}\n`); }
function redactedConfiguration(value) {
  const copy = structuredClone(value);
  for (const key of ['secret', 'secrets']) if (copy[key]) copy[key] = '[redacted]';
  if (Array.isArray(copy.keys)) copy.keys = copy.keys.map((key) => ({ id: key?.id || key?.kid || '[key]', secret: '[redacted]' }));
  if (copy.encryption?.secret) copy.encryption.secret = '[redacted]';
  return copy;
}
function usage() {
  process.stdout.write([
    'RawNode Session enterprise CLI',
    '',
    '  rawnode-session doctor [--production] [--profile production]',
    '  rawnode-session keys:check [--production]',
    '  rawnode-session config [--profile enterprise]',
    '  rawnode-session bench [--iterations 10000]',
    '',
    'The CLI reads SESSION_SECRET, APP_KEY, or RAWNODE_APP_KEY.',
    '',
  ].join('\n'));
}

const { args, options } = parse(process.argv.slice(2));
const command = args.shift();
const profile = String(options.profile || defaultConfig.profile || (bool(options.production) ? 'production' : 'compat'));
const secret = process.env.SESSION_SECRET || process.env.APP_KEY || process.env.RAWNODE_APP_KEY;

try {
  if (!command || command === 'help' || bool(options.help)) {
    usage();
  } else if (command === 'config') {
    const configuration = new SessionConfiguration({ ...defaultConfig, profile });
    output({ ok: true, configuration: redactedConfiguration(configuration.toJSON()) });
  } else if (command === 'keys:check') {
    const result = validateSessionSecrets(secret, {
      production: bool(options.production) || profile === 'production' || profile === 'strict',
      strict: profile === 'strict',
    });
    output({ ok: result.ok, keys: result.keys, errors: result.errors, warnings: result.warnings });
    process.exitCode = result.ok ? 0 : 1;
  } else if (command === 'doctor') {
    if (!secret) {
      output({
        ok: false,
        checkedAt: new Date().toISOString(),
        summary: { total: 1, passed: 0, failed: 1, warnings: 0 },
        checks: [{ ok: false, code: 'SESSION_SECRET_MISSING', message: 'SESSION_SECRET, APP_KEY, or RAWNODE_APP_KEY is required.' }],
      });
      process.exitCode = 1;
    } else {
      const store = new MemoryStore({ autoPrune: false });
      const manager = new SessionManager({
        ...defaultConfig,
        profile,
        secret,
        driver: 'memory',
        store,
        ownsStore: true,
      });
      try {
        const report = await new SessionDoctorCommand(manager).inspect({
          production: bool(options.production) || profile === 'production' || profile === 'strict',
        });
        output(report);
        process.exitCode = report.ok ? 0 : 1;
      } finally {
        await manager.close();
      }
    }
  } else if (command === 'bench' || command === 'benchmark') {
    const store = new MemoryStore({ autoPrune: false });
    const manager = new SessionManager({
      profile: 'test',
      secret: secret || Buffer.alloc(32, 11),
      driver: 'memory',
      store,
      ownsStore: true,
    });
    try {
      await new SessionBenchmarkCommand(manager).handle({
        iterations: Number(options.iterations) || 10_000,
        return: false,
      });
    } finally {
      await manager.close();
    }
  } else {
    throw new Error(`Unknown command '${command}'.`);
  }
} catch (error) {
  output({ ok: false, error: { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) } });
  process.exitCode = 1;
}
