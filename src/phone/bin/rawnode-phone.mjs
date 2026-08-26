#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Phone } from '../index.mjs';
import defaultConfig from '../config/phone.mjs';

function parseArgs(args) {
  const options = {}; const positional = [];
  for (let index = 0; index < args.length; index++) {
    const value = args[index];
    if (!value.startsWith('--')) { positional.push(value); continue; }
    const equal = value.indexOf('=');
    if (equal > 0) { options[value.slice(2, equal)] = value.slice(equal + 1); continue; }
    const key = value.slice(2); const next = args[index + 1];
    if (next != null && !next.startsWith('--')) { options[key] = next; index += 1; } else options[key] = true;
  }
  return { positional, options };
}
async function loadConfig(file) { if (!file) return defaultConfig; const imported = await import(pathToFileURL(path.resolve(process.cwd(), file)).href); return imported.default || imported; }
function print(value) { process.stdout.write(`${JSON.stringify(value, null, 2)}\n`); }

const { positional, options } = parseArgs(process.argv.slice(2));
const command = positional[0] || 'help';
if (command === 'help') {
  process.stdout.write('RawNode Phone\n\nCommands:\n  doctor [--config file]\n  providers [--config file]\n  send <to> <message> [--provider name] [--config file]\n  metrics [--config file]\n');
  process.exit(0);
}
const config = await loadConfig(options.config);
const phone = new Phone(config);
try {
  if (command === 'doctor') print(await phone.doctor());
  else if (command === 'providers') print(phone.manager.registry.metadata());
  else if (command === 'metrics') print(phone.metricsSnapshot());
  else if (command === 'send') {
    const to = positional[1]; const message = positional.slice(2).join(' ');
    if (!to || !message) throw new Error('Usage: rawnode-phone send <to> <message> [--provider name]');
    print((await phone.sendDetailed({ to, message, provider: options.provider, idempotencyKey: options['idempotency-key'] })).toJSON({ includeRaw: options.raw === true }));
  } else throw new Error(`Unknown command: ${command}`);
} catch (error) {
  process.stderr.write(`[rawnode-phone] ${error?.stack || error}\n`); process.exitCode = 1;
} finally { await phone.close(); }
