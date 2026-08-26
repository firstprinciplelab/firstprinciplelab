#!/usr/bin/env node
'use strict';

import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const options = parseArgs(process.argv.slice(2));
const root = path.resolve(options.root || process.cwd());
const iterations = bounded(options.iterations, 1_000, 10, 100_000);
const config = (await import(pathToFileURL(path.join(root, 'config/docs.js')).href)).default;
const { DocsCatalog } = await import(pathToFileURL(path.join(root, 'app/Services/Docs/DocsCatalog.js')).href);
const { DocsSearchIndex } = await import(pathToFileURL(path.join(root, 'app/Services/Docs/DocsSearchIndex.js')).href);
const { DocsManifest } = await import(pathToFileURL(path.join(root, 'app/Services/Docs/DocsManifest.js')).href);

const delay = monitorEventLoopDelay({ resolution: 10 });
delay.enable();
const catalog = new DocsCatalog(config);
const search = new DocsSearchIndex(catalog, config.search);
const manifest = new DocsManifest({ root, config, catalog });

const scenarios = [];
scenarios.push(await measure('catalog.resolvePath', iterations, () => catalog.resolvePath('/docs/1.x/live/components')));
scenarios.push(await measure('search.query', iterations, () => search.search('live components validation', { limit: 12 })));
scenarios.push(await measure('sidebar.render', iterations, () => new URLSearchParams({ html: String(catalog.sections().length) }).toString()));
scenarios.push(await measureAsync('manifest.build', Math.min(50, Math.max(5, Math.floor(iterations / 100))), async () => await manifest.build()));
delay.disable();

const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  environment: { node: process.version, platform: process.platform, arch: process.arch },
  root,
  iterations,
  pages: catalog.list().length,
  scenarios,
  eventLoopDelay: { meanMs: nanosecondsToMs(delay.mean), p95Ms: nanosecondsToMs(delay.percentile(95)), p99Ms: nanosecondsToMs(delay.percentile(99)), maxMs: nanosecondsToMs(delay.max) },
  memory: process.memoryUsage(),
  boundaries: ['in-process', 'no HTTP', 'no native browser', 'no Redis', 'no database', 'no competitor'],
};
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);

async function measure(name, count, fn) { const values = []; const start = performance.now(); for (let i = 0; i < count; i++) { const at = performance.now(); fn(); values.push(performance.now() - at); } return summarize(name, count, performance.now() - start, values); }
async function measureAsync(name, count, fn) { const values = []; const start = performance.now(); for (let i = 0; i < count; i++) { const at = performance.now(); await fn(); values.push(performance.now() - at); } return summarize(name, count, performance.now() - start, values); }
function summarize(name, count, totalMs, values) { values.sort((a, b) => a - b); return { name, count, totalMs, operationsPerSecond: count / (totalMs / 1000), p50Ms: percentile(values, .5), p95Ms: percentile(values, .95), p99Ms: percentile(values, .99), maxMs: values.at(-1) || 0 }; }
function percentile(values, p) { return values[Math.min(values.length - 1, Math.max(0, Math.ceil(values.length * p) - 1))] || 0; }
function nanosecondsToMs(value) { return Number.isFinite(value) ? value / 1e6 : 0; }
function bounded(value, fallback, min, max) { const number = Number(value); return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback; }
function parseArgs(argv) { const out = {}; for (let i = 0; i < argv.length; i++) { const token = String(argv[i]); if (!token.startsWith('--')) continue; const eq = token.indexOf('='); if (eq !== -1) out[token.slice(2, eq)] = token.slice(eq + 1); else { const key = token.slice(2); const next = argv[i + 1]; if (next !== undefined && !String(next).startsWith('--')) { out[key] = next; i++; } else out[key] = true; } } return out; }
