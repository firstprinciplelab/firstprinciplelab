'use strict';

import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { runLoad } from './load.js';

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 || process.argv[index + 1] == null ? fallback : process.argv[index + 1];
}
function numberArg(name, fallback) { const value = Number(arg(name, fallback)); return Number.isFinite(value) ? value : fallback; }
function listArg(name, fallback) { return String(arg(name, fallback)).split(',').map((item) => item.trim()).filter(Boolean); }

const host = String(arg('--host', '127.0.0.1'));
const port = numberArg('--port', 3000);
const scenario = String(arg('--scenario', 'hello'));
const frameworks = listArg('--frameworks', 'rawnode,node');
const routes = numberArg('--routes', 10_000);
const mwDepth = numberArg('--mw', 50);
const durationMs = numberArg('--duration-ms', numberArg('-d', 5_000));
const warmupMs = numberArg('--warmup-ms', 1_000);
const concurrency = numberArg('--connections', numberArg('-c', 50));
const pipelining = numberArg('--pipelining', numberArg('-p', 1));
const jsonOutput = process.argv.includes('--json');
const custom = parseCustomServers(listArg('--server', ''));

const builtins = {
  rawnode: path.resolve('bench/server.js'),
  node: path.resolve('bench/servers/node.js'),
};

const targetPath = {
  hello: '/', middleware: '/', params: '/users/123', use_params: '/api/1/users/123',
  use_wildcard: '/assets/a/b/c.js', format: '/fmt', many_routes: '/target', json: '/json', async: '/async',
}[scenario] || '/';
const headers = scenario === 'format' ? { Accept: 'application/json,text/html;q=0.9' } : {};
const results = [];

for (const framework of frameworks) {
  const script = custom.get(framework) || builtins[framework];
  if (!script) throw new Error(`No benchmark server registered for '${framework}'. Use --server ${framework}=/absolute/server.js.`);
  const child = spawn(process.execPath, [script], {
    env: { ...process.env, NODE_ENV: 'production', HOST: host, PORT: String(port), SCENARIO: scenario, ROUTES: String(routes), MW: String(mwDepth) },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    await waitForPort(host, port, scenario === 'many_routes' ? 30_000 : 8_000, child);
    const result = await runLoad({
      url: `http://${host}:${port}${targetPath}`,
      durationMs,
      warmupMs,
      concurrency,
      pipelining,
      headers,
    });
    results.push({ framework, ...result });
  } finally {
    await stop(child);
  }
}

if (jsonOutput) {
  process.stdout.write(`${JSON.stringify({ scenario, results }, null, 2)}\n`);
} else {
  process.stdout.write(`\nScenario: ${scenario}\n`);
  process.stdout.write('| runtime | req/sec | p50 ms | p95 ms | p99 ms | throughput B/s | errors | non-2xx |\n');
  process.stdout.write('|---|---:|---:|---:|---:|---:|---:|---:|\n');
  for (const result of results) {
    process.stdout.write(`| ${result.framework} | ${fmt(result.requestsPerSecond)} | ${fmt(result.latencyMs.p50)} | ${fmt(result.latencyMs.p95)} | ${fmt(result.latencyMs.p99)} | ${fmt(result.throughputBytesPerSecond, 0)} | ${result.errors} | ${result.non2xx} |\n`);
  }
  process.stdout.write('\n');
}

function parseCustomServers(entries) {
  const map = new Map();
  for (const entry of entries) {
    const separator = entry.indexOf('=');
    if (separator > 0) map.set(entry.slice(0, separator), path.resolve(entry.slice(separator + 1)));
  }
  return map;
}
function waitForPort(hostname, targetPort, timeoutMs, child) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tryConnect = () => {
      if (child.exitCode != null) return reject(new Error(`Benchmark server exited with code ${child.exitCode}`));
      const socket = net.connect({ host: hostname, port: targetPort });
      socket.once('connect', () => { socket.destroy(); resolve(); });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - started >= timeoutMs) reject(new Error(`Timed out waiting for ${hostname}:${targetPort}`));
        else setTimeout(tryConnect, 25).unref?.();
      });
    };
    tryConnect();
  });
}
async function stop(child) {
  if (!child || child.exitCode != null) return;
  child.kill('SIGTERM');
  await Promise.race([
    new Promise((resolve) => child.once('exit', resolve)),
    new Promise((resolve) => setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 2_000)),
  ]);
}
function fmt(value, digits = 1) { return Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : 'n/a'; }
