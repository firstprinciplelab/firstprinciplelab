'use strict';

import TcpClient from '../client/index.js';
import { validateTcpOptions } from '../config/validation.js';
import { normalizeTcpOptions } from '../config/TcpConfiguration.js';
import { CAPABILITY, PROTOCOL_VERSION } from '../protocol/constants.js';
import { runBenchmark } from '../benchmarks/run.js';

function parse(argv) {
  const positional = [];
  const options = {};
  for (let index = 0; index < argv.length; index++) {
    const value = argv[index];
    if (!value.startsWith('--')) { positional.push(value); continue; }
    const equal = value.indexOf('=');
    if (equal >= 0) { options[value.slice(2, equal)] = value.slice(equal + 1); continue; }
    const name = value.slice(2);
    const next = argv[index + 1];
    if (next != null && !next.startsWith('--')) { options[name] = next; index++; }
    else options[name] = true;
  }
  return { command: positional.shift() || 'help', positional, options };
}

function print(value, json = false) {
  if (json || typeof value !== 'string') process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  else process.stdout.write(`${value}\n`);
}

function configFromOptions(options) {
  return normalizeTcpOptions({
    profile: options.profile || 'enterprise',
    server: {
      host: options.host || '0.0.0.0',
      port: Number(options.port) || 7070,
      maxConnections: options['max-connections'] == null ? undefined : Number(options['max-connections']),
    },
    compression: { enabled: options.compression === true || options.compression === 'true' },
  });
}

export async function runCli(argv = process.argv.slice(2)) {
  const { command, positional, options } = parse(argv);
  const json = options.json === true;
  if (command === 'help' || command === '--help') {
    print('rawnode-tcp doctor|config:check|protocol|probe|bench [options]');
    return 0;
  }
  if (command === 'protocol') {
    print({ name: 'rawnode-tcp', versions: Object.values(PROTOCOL_VERSION), capabilities: Object.values(CAPABILITY), frameVersions: ['v1', 'v2', 'v3'] }, json);
    return 0;
  }
  if (command === 'config:check') {
    const config = configFromOptions(options);
    const result = validateTcpOptions(config, { throwOnError: false });
    print(result, json);
    return result.ok ? 0 : 3;
  }
  if (command === 'doctor') {
    const config = configFromOptions(options);
    const validation = validateTcpOptions(config, { throwOnError: false });
    const result = {
      ok: validation.ok && Number(process.versions.node.split('.')[0]) >= 20,
      node: process.version,
      platform: process.platform,
      zeroDependencies: true,
      validation,
      protocol: { versions: Object.values(PROTOCOL_VERSION), capabilities: Object.values(CAPABILITY) },
      limits: config.flow,
    };
    print(result, json);
    return result.ok ? 0 : 3;
  }
  if (command === 'probe') {
    const host = positional[0] || options.host || '127.0.0.1';
    const port = Number(positional[1] || options.port || 7070);
    const client = new TcpClient(host, port, { connectTimeoutMs: Number(options.timeout) || 5000, heartbeat: { enabled: false }, compression: { enabled: options.compression === true } });
    try {
      const started = Date.now();
      await client.connectAsync();
      const ping = await client.ping({ timeoutMs: Number(options.timeout) || 5000 });
      print({ ok: true, host, port, connectMs: Date.now() - started, ...ping, health: client.health() }, json);
      return 0;
    } finally { await client.close().catch(() => {}); }
  }
  if (command === 'bench') {
    const result = await runBenchmark({ iterations: Number(options.iterations) || 1000, concurrency: Number(options.concurrency) || 16, payloadBytes: Number(options.bytes) || 16 });
    print(result, json);
    return 0;
  }
  throw new Error(`Unknown command: ${command}`);
}
