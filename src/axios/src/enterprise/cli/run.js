'use strict';

import http from 'node:http';
import { performance } from 'node:perf_hooks';
import defaultConfig from '../../../config/axios.js';
import { AxiosConfiguration } from '../foundation/AxiosConfiguration.js';
import { HttpClient } from '../client/HttpClient.js';

export async function runCli(argv = process.argv.slice(2)) {
  const { command, args, options } = parse(argv);
  if (!command || command === 'help' || options.help) { usage(); return 0; }
  if (command === 'config') {
    const configuration = createConfiguration(options);
    output({ ok: true, configuration: configuration.toJSON() });
    return 0;
  }
  if (command === 'doctor') {
    const client = new HttpClient({ name: 'doctor', configuration: createConfiguration(options) });
    try {
      const diagnostics = client.diagnostics();
      output({ ok: client.health.check().live, health: client.health.check(), diagnostics });
      return client.health.check().live ? 0 : 1;
    } finally { await client.close(); }
  }
  if (command === 'clients') {
    output({ default: defaultConfig.default, clients: [defaultConfig.default, ...Object.keys(defaultConfig.clients || {})] });
    return 0;
  }
  if (command === 'request') return await requestCommand(args, options);
  if (command === 'bench') return await benchCommand(options);
  throw new Error(`Unknown command '${command}'.`);
}

async function requestCommand(args, options) {
  const url = args[0];
  if (!url) throw new Error('Usage: rawnode-axios request <url> [--method GET] [--data JSON]');
  const configuration = createConfiguration(options);
  const client = new HttpClient({ name: 'cli', configuration });
  try {
    const headers = parseHeaders(options.header || options.headers);
    const data = options.data == null ? undefined : parseData(options.data);
    const response = await client.request({
      url,
      method: options.method || 'GET',
      headers,
      json: data,
      responseType: options['response-type'] || 'auto',
      throwHttpErrors: options.throw === true,
      timeout: options.timeout ? { totalMs: Number(options.timeout) } : undefined,
    });
    output(response.toJSON());
    return response.failed() ? 2 : 0;
  } finally { await client.close(); }
}

async function benchCommand(options) {
  const server = http.createServer((_req, res) => { res.setHeader('content-type', 'application/json'); res.end('{"ok":true}'); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  const url = `http://127.0.0.1:${address.port}/`;
  const iterations = Math.max(1, Number(options.iterations) || 1_000);
  const concurrency = Math.max(1, Number(options.concurrency) || 25);
  const client = new HttpClient({ config: { ...defaultConfig, profile: 'compat', cache: { enabled: false }, retry: { enabled: false, maxAttempts: 1 }, security: { ...defaultConfig.security, allowPrivateNetworks: true, allowLoopback: true } } });
  const started = performance.now();
  let cursor = 0;
  try {
    await Promise.all(Array.from({ length: Math.min(concurrency, iterations) }, async () => {
      while (cursor < iterations) { cursor++; await client.get(url); }
    }));
    const durationMs = performance.now() - started;
    output({ ok: true, iterations, concurrency, durationMs, requestsPerSecond: iterations / (durationMs / 1_000), metrics: client.metrics.snapshot() });
    return 0;
  } finally {
    await client.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

function createConfiguration(options) {
  const profile = options.profile || defaultConfig.profile;
  return new AxiosConfiguration({
    ...defaultConfig,
    profile,
    security: {
      ...defaultConfig.security,
      allowPrivateNetworks: options['allow-private'] === true ? true : defaultConfig.security.allowPrivateNetworks,
      allowLoopback: options['allow-private'] === true ? true : defaultConfig.security.allowLoopback,
    },
  });
}
function parse(argv) {
  const args = [];
  const options = Object.create(null);
  let command = null;
  for (let index = 0; index < argv.length; index++) {
    const value = argv[index];
    if (!command && !value.startsWith('-')) { command = value; continue; }
    if (!value.startsWith('--')) { args.push(value); continue; }
    const equal = value.indexOf('=');
    if (equal >= 0) { assignOption(options, value.slice(2, equal), value.slice(equal + 1)); continue; }
    const key = value.slice(2);
    const next = argv[index + 1];
    if (next != null && !next.startsWith('--')) { assignOption(options, key, next); index++; }
    else assignOption(options, key, true);
  }
  return { command, args, options };
}
function assignOption(options, key, value) { if (options[key] === undefined) options[key] = value; else options[key] = Array.isArray(options[key]) ? [...options[key], value] : [options[key], value]; }
function parseHeaders(value) {
  const headers = {};
  for (const item of Array.isArray(value) ? value : value ? [value] : []) {
    const colon = String(item).indexOf(':');
    if (colon < 1) throw new Error(`Invalid header '${item}'. Use --header 'Name: value'.`);
    headers[String(item).slice(0, colon).trim()] = String(item).slice(colon + 1).trim();
  }
  return headers;
}
function parseData(value) { try { return JSON.parse(String(value)); } catch { return String(value); } }
function output(value) { process.stdout.write(`${JSON.stringify(value, null, 2)}\n`); }
function usage() {
  process.stdout.write([
    'RawNode Axios enterprise CLI',
    '',
    '  rawnode-axios doctor [--profile production]',
    '  rawnode-axios config [--profile enterprise]',
    '  rawnode-axios clients',
    '  rawnode-axios request <url> [--method GET] [--data JSON] [--header "Name: value"] [--allow-private]',
    '  rawnode-axios bench [--iterations 1000] [--concurrency 25]',
    '',
  ].join('\n'));
}
