#!/usr/bin/env node
'use strict';

import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const files = [];
for (const directory of ['vendor/rawnode-live/server/src', 'vendor/app/resources/assets/js/live']) {
  await walk(path.join(root, directory), files);
}
for (const file of ['reference/browser/live.js', 'reference/browser/rawnode-live-page.js', 'reference/browser/rawnode-sdspa.js']) files.push(path.join(root, file));

const patterns = [
  /(?:emit|dispatch)\?*\.?(?:call)?\(\s*['"]([^'"]+)['"]/g,
  /(?:emit|dispatch)\s*\(\s*['"]([^'"]+)['"]/g,
  /new\s+CustomEvent\(\s*['"]([^'"]+)['"]/g,
  /\.(?:fire|trigger)\(\s*['"]([^'"]+)['"]/g,
];
const records = new Map();
for (const file of files) {
  const source = await readFile(file, 'utf8');
  const lines = source.split(/\r?\n/);
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const event = match[1];
      if (!isEvent(event)) continue;
      const before = source.slice(0, match.index);
      const line = before.split(/\r?\n/).length;
      const expression = String(lines[line - 1] || '').trim().replace(/\s+/g, ' ').slice(0, 240);
      const key = `${event}|${path.relative(root, file)}|${line}`;
      records.set(key, {
        event,
        layer: layerFor(file, event),
        phase: phaseFor(event),
        delivery: deliveryFor(file, event),
        source: path.relative(root, file).split(path.sep).join('/'),
        line,
        expression,
      });
    }
  }
}
const events = Array.from(records.values()).sort((left, right) => left.event.localeCompare(right.event) || left.source.localeCompare(right.source) || left.line - right.line);
const uniqueEvents = Array.from(new Set(events.map((entry) => entry.event))).sort();
const inventory = { schemaVersion: 1, uniqueEventCount: uniqueEvents.length, emissionCount: events.length, uniqueEvents, emissions: events };
const output = path.join(root, 'validation/event-inventory.json');
await writeFile(output, `${JSON.stringify(inventory, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ ok: true, output: path.relative(root, output), uniqueEvents: uniqueEvents.length, emissions: events.length })}\n`);

async function walk(directory, output) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && entry.name.endsWith('.js')) output.push(absolute);
  }
}
function isEvent(value) {
  return value.includes(':') || /^(?:backpressure|close|connected|disconnected|error|open|queued)$/.test(value);
}
function layerFor(file, event) {
  const normalized = String(file).split(path.sep).join('/');
  if (normalized.includes('/server/') || normalized.includes('/LiveServiceProvider.js')) return 'server';
  if (normalized.includes('rawnode-live-page') || normalized.includes('rawnode-sdspa') || event.startsWith('raw:')) return 'document';
  if (normalized.includes('/transport/')) return 'transport';
  return 'browser-control-plane';
}
function phaseFor(event) {
  if (event.endsWith(':before')) return 'before';
  if (event.endsWith(':after')) return 'after';
  if (event.includes('failed') || event === 'error') return 'failure';
  if (event.includes('closed') || event.includes('removed') || event.includes('stopped') || event.includes('detached')) return 'teardown';
  if (event.includes('started') || event.includes('ready') || event.includes('loaded') || event.includes('created') || event.includes('adopted') || event === 'open' || event === 'connected') return 'startup';
  return 'state-change';
}
function deliveryFor(file, event) {
  const normalized = String(file).split(path.sep).join('/');
  if (normalized.includes('reference/browser') || event.startsWith('raw:')) return 'synchronous-local-document';
  if (normalized.includes('/transport/')) return 'local-adapter-listener';
  if (normalized.includes('/server/') || normalized.includes('/LiveServiceProvider.js')) return 'application-event-dispatcher-best-effort';
  return 'in-process-lifecycle-bus';
}
