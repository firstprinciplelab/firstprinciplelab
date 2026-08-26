#!/usr/bin/env node
'use strict';

import process from 'node:process';
import { runRedisDoctor, formatDoctorReport } from '../doctor/index.js';
import { safeRedisOptions, validateRedisOptions } from '../config/options.js';

function parseArgs(argv) {
  const positionals = [];
  const options = Object.create(null);
  for (let i = 0; i < argv.length; i++) {
    const value = argv[i];
    if (!value.startsWith('--')) { positionals.push(value); continue; }
    const equal = value.indexOf('=');
    if (equal !== -1) { options[value.slice(2, equal)] = value.slice(equal + 1); continue; }
    const name = value.slice(2);
    const next = argv[i + 1];
    if (next != null && !next.startsWith('--')) { options[name] = next; i++; }
    else options[name] = true;
  }
  return { positionals, options };
}

function bool(value, fallback = false) {
  if (value == null) return fallback;
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function csv(value) {
  return value == null ? undefined : String(value).split(',').map((item) => item.trim()).filter(Boolean);
}

function buildRedisOptions(positionals, flags) {
  const url = flags.url || positionals.find((item) => /^(?:redis|rediss):\/\//i.test(item));
  const out = {
    ...(url ? { url } : {}),
    profile: flags.profile || process.env.REDIS_PROFILE || 'enterprise',
    driver: flags.driver || process.env.REDIS_DRIVER || 'standalone',
    host: flags.host || process.env.REDIS_HOST,
    port: flags.port || process.env.REDIS_PORT,
    username: flags.username || process.env.REDIS_USERNAME,
    password: flags['password-env'] ? process.env[String(flags['password-env'])] : process.env.REDIS_PASSWORD,
    database: flags.db || process.env.REDIS_DB,
    protocol: flags.protocol || process.env.REDIS_PROTOCOL,
    tls: bool(flags.tls, false) || undefined,
    autoConnect: false,
    lazyConnect: true,
  };
  const nodes = csv(flags.nodes || process.env.REDIS_CLUSTER_NODES);
  const sentinels = csv(flags.sentinels || process.env.REDIS_SENTINELS);
  if (nodes) out.nodes = nodes;
  if (sentinels) out.sentinels = sentinels;
  if (flags.master || process.env.REDIS_SENTINEL_MASTER) out.masterName = flags.master || process.env.REDIS_SENTINEL_MASTER;
  return Object.fromEntries(Object.entries(out).filter(([, value]) => value !== undefined && value !== ''));
}

function usage() {
  return `RawNode Redis CLI\n\nUsage:\n  rawnode-redis doctor [redis://...] [--json] [--write-probe]\n  rawnode-redis config:check [redis://...] [--json]\n\nConnection flags:\n  --profile enterprise|compat   --driver standalone|cluster|sentinel\n  --host HOST --port PORT       --protocol 2|3 --tls\n  --nodes host:port,...          --sentinels host:port,... --master NAME\n  --username USER               --password-env ENV_NAME\n  --timeout MS                  --write-probe\n`;
}

const { positionals, options } = parseArgs(process.argv.slice(2));
const command = positionals[0] && !/^(?:redis|rediss):\/\//i.test(positionals[0]) ? positionals.shift() : 'doctor';

try {
  if (command === 'help' || options.help) {
    process.stdout.write(usage());
  } else if (command === 'config:check' || command === 'config') {
    const redis = buildRedisOptions(positionals, options);
    const result = validateRedisOptions(redis);
    const payload = { ...result, options: result.options ? safeRedisOptions(result.options) : null };
    process.stdout.write(options.json ? `${JSON.stringify(payload, null, 2)}\n` : `${payload.ok ? 'Redis configuration is valid.' : payload.errors.map((item) => `${item.code}: ${item.message}`).join('\n')}\n`);
    process.exitCode = payload.ok ? 0 : 3;
  } else if (command === 'doctor') {
    const redis = buildRedisOptions(positionals, options);
    const report = await runRedisDoctor(redis, {
      timeoutMs: Number(options.timeout || process.env.REDIS_DOCTOR_TIMEOUT || 5_000),
      writeProbe: bool(options['write-probe'], false),
    });
    process.stdout.write(formatDoctorReport(report, { json: options.json === true }));
    process.exitCode = report.ok ? 0 : 2;
  } else {
    process.stderr.write(`Unknown command: ${command}\n\n${usage()}`);
    process.exitCode = 64;
  }
} catch (error) {
  const payload = { ok: false, error: { name: error?.name, code: error?.code, message: error?.message || String(error) } };
  process.stderr.write(options.json ? `${JSON.stringify(payload, null, 2)}\n` : `[rawnode-redis] ${payload.error.code || 'ERROR'}: ${payload.error.message}\n`);
  process.exitCode = 2;
}
