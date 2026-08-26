'use strict';

import { readFile } from 'node:fs/promises';
import { HashManager } from '../hash/index.js';
import { HashCalibrator, HashBenchmarker, HashMigrationPlanner } from '../operations/index.js';

export async function runCli(argv = process.argv.slice(2), io = {}) {
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;
  const { command, args, options } = parse(argv);
  const manager = createManager(options);
  try {
    if (!command || command === 'help' || options.help) {
      stdout.write(`${help()}\n`);
      return 0;
    }

    if (command === 'capabilities' || command === 'hash:capabilities') return write(manager.capabilities(), options, stdout);
    if (command === 'doctor' || command === 'hash:doctor') return write(await manager.doctor(), options, stdout, (value) => value.ok ? 0 : 2);
    if (command === 'self-test' || command === 'hash:self-test') return write(await manager.healthService.selfTest(), options, stdout, (value) => value.ok ? 0 : 2);
    if (command === 'policy' || command === 'hash:policy') return write(manager.resolvePolicy().toJSON(), options, stdout);
    if (command === 'inspect' || command === 'hash:inspect') {
      if (!args[0]) throw usageError('hash:inspect requires a PHC or legacy hash record');
      return write(manager.inspect(args[0]), options, stdout);
    }
    if (command === 'calibrate' || command === 'hash:calibrate') {
      return write(await new HashCalibrator(manager).calibrate(options), options, stdout);
    }
    if (command === 'bench' || command === 'hash:bench') {
      return write(await new HashBenchmarker(manager).run({ ...options, passwordRuns: options.passwordRuns ?? options['password-runs'] }), options, stdout);
    }
    if (command === 'migrate-plan' || command === 'hash:migrate-plan') {
      const records = args.slice();
      if (options.file) records.push(...await loadRecords(options.file));
      if (records.length === 0) throw usageError('hash:migrate-plan requires records or --file');
      return write(new HashMigrationPlanner(manager).plan(records, { profile: options.profile }), options, stdout, (value) => value.invalid > 0 ? 2 : 0);
    }

    throw usageError(`Unknown command: ${command}`);
  } catch (error) {
    stderr.write(`[rawnode-hash] ${error?.message || error}\n`);
    if (options.debug && error?.stack) stderr.write(`${error.stack}\n`);
    return error?.code === 'HASH_CLI_USAGE' ? 2 : 1;
  } finally {
    await manager.dispose({ drain: true });
  }
}

function createManager(options) {
  const profile = String(options.profile || process.env.HASH_PROFILE || 'balanced');
  return new HashManager({
    profile,
    production: false,
    pepper: process.env.HASH_PEPPER || undefined,
    pepperId: process.env.HASH_PEPPER_ID || 'legacy',
    execution: {
      mode: options.worker ? 'worker' : 'native',
      scheduler: { concurrency: number(options.concurrency, 2) },
      worker: { size: number(options.workers, 2) },
    },
  });
}

async function loadRecords(filePath) {
  const raw = await readFile(String(filePath), 'utf8');
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map((entry) => typeof entry === 'string' ? entry : entry?.hash).filter(Boolean);
  } catch {}
  return raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function parse(argv) {
  const args = [];
  const options = Object.create(null);
  let command = null;
  for (let index = 0; index < argv.length; index++) {
    const item = argv[index];
    if (!item.startsWith('--') && command == null) { command = item; continue; }
    if (!item.startsWith('--')) { args.push(item); continue; }
    const equals = item.indexOf('=');
    if (equals > 2) { options[item.slice(2, equals)] = item.slice(equals + 1); continue; }
    const key = item.slice(2);
    const next = argv[index + 1];
    if (next != null && !next.startsWith('--')) { options[key] = next; index++; }
    else options[key] = true;
  }
  return { command, args, options };
}

function write(value, options, stdout, code = () => 0) {
  stdout.write(options.json ? `${JSON.stringify(value, null, 2)}\n` : `${format(value)}\n`);
  return code(value);
}

function format(value) {
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2);
}

function number(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function usageError(message) { const error = new Error(message); error.code = 'HASH_CLI_USAGE'; return error; }

function help() {
  return [
    'RawNode Hash CLI',
    '',
    '  hash:doctor [--json]                 Production readiness report',
    '  hash:self-test [--json]              Run known-answer self-tests',
    '  hash:capabilities [--json]            Runtime and algorithm capabilities',
    '  hash:policy [--profile balanced]      Effective redacted policy',
    '  hash:inspect <record> [--json]        Inspect PHC/legacy metadata safely',
    '  hash:calibrate --target 250 [--json]  Recommend scrypt cost',
    '  hash:bench [--iterations 10000]       Runtime and event-loop benchmark',
    '  hash:migrate-plan <records...>         Secret-free migration inventory',
  ].join('\n');
}

export default runCli;
