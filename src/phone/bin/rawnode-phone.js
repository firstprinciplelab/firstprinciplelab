#!/usr/bin/env node
"use strict";

const defaultConfig = require('../config/phone.cjs');
const { Phone } = require('../src/Phone.cjs');

function parse(argv) {
  const [command = 'help', ...rest] = argv;
  const options = {};
  const params = [];
  for (let index = 0; index < rest.length; index++) {
    const value = rest[index];
    if (value.startsWith('--')) {
      const key = value.slice(2);
      const next = rest[index + 1];
      if (next != null && !next.startsWith('--')) { options[key] = next; index++; }
      else options[key] = true;
    } else params.push(value);
  }
  return { command, options, params };
}

function print(value, json = false) {
  if (json || typeof value === 'object') process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  else process.stdout.write(`${value}\n`);
}

async function main() {
  const { command, options } = parse(process.argv.slice(2));
  const config = { ...defaultConfig, profile: options.profile || defaultConfig.profile };
  const phone = new Phone(config);
  try {
    if (command === 'doctor' || command === 'phone:doctor') return print(await phone.doctor(), options.json === true);
    if (command === 'providers' || command === 'phone:providers') {
      return print(phone.manager.providerNames().map((name) => ({ name, capabilities: Array.from(phone.provider(name).capabilities?.() || []) })), options.json === true);
    }
    if (command === 'send' || command === 'phone:send') {
      if (!options.to || !options.message) throw new Error('Usage: rawnode-phone send --to <number> --message <text> [--provider <name>]');
      const result = await phone.sendDetailed({ to: options.to, message: options.message, provider: options.provider, idempotencyKey: options.idempotency });
      return print(result.toJSON({ includeRaw: options.raw === true }), true);
    }
    if (command === 'metrics' || command === 'phone:metrics') return print(phone.metrics(), true);
    print('RawNode Phone commands: doctor, providers, send, metrics');
  } finally { await phone.close(); }
}

main().catch((error) => {
  process.stderr.write(`[rawnode-phone] ${error?.stack || error}\n`);
  process.exitCode = error?.code === 'PHONE_CONFIGURATION_ERROR' ? 3 : 1;
});
