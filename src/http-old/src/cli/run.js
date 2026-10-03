'use strict';

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runDoctor, formatDoctor } from './doctor.js';
import { profileDefaults } from '../foundation/ApplicationSettings.js';

function parseArgs(args) {
  const positional = [];
  const options = Object.create(null);
  for (let index = 0; index < args.length; index++) {
    const value = args[index];
    if (!value.startsWith('--')) { positional.push(value); continue; }
    const equals = value.indexOf('=');
    if (equals !== -1) {
      options[value.slice(2, equals)] = value.slice(equals + 1);
      continue;
    }
    const name = value.slice(2);
    const next = args[index + 1];
    if (next != null && !next.startsWith('--')) { options[name] = next; index++; }
    else options[name] = true;
  }
  return { positional, options };
}

function print(value, json = false) {
  process.stdout.write(json || typeof value !== 'string' ? `${JSON.stringify(value, null, 2)}\n` : value);
}

async function loadApplication(modulePath) {
  if (!modulePath) throw new Error('routes requires an application module path.');
  const module = await import(pathToFileURL(path.resolve(process.cwd(), modulePath)).href);
  let app = module.app || module.default;
  if (typeof app === 'function' && typeof app.routes !== 'function') app = await app();
  if (!app || typeof app.manifest !== 'function') throw new Error('Application module must export a RawNode app or an app factory.');
  return app;
}

export async function runCli(argv = process.argv.slice(2)) {
  const { positional, options } = parseArgs(argv);
  const command = positional.shift() || 'help';
  const json = options.json === true || options.format === 'json';

  if (command === 'doctor') {
    const result = await runDoctor({ root: options.root });
    print(json ? result : formatDoctor(result), json);
    return result.ok ? 0 : 1;
  }

  if (command === 'profile' || command === 'config') {
    const profile = positional.shift() || options.profile || 'enterprise';
    print(profileDefaults(profile), true);
    return 0;
  }

  if (command === 'routes') {
    const app = await loadApplication(positional.shift() || options.app);
    await app.ready?.();
    const manifest = app.manifest();
    print(json ? (options.manifest === true ? manifest : manifest.routes) : `${app.printRoutes()}\n`, json);
    if (options.close !== 'false') await app.close?.({ closeSharedWorkers: false });
    return 0;
  }

  if (command === 'route:explain') {
    const app = await loadApplication(positional.shift() || options.app);
    const method = positional.shift() || options.method || 'GET';
    const target = positional.shift() || options.url || options.path || '/';
    await app.ready?.();
    print(app.explain(method, target), true);
    if (options.close !== 'false') await app.close?.({ closeSharedWorkers: false });
    return 0;
  }

  if (command === 'help' || command === '--help' || command === '-h') {
    process.stdout.write([
      'RawNode HTTP CLI',
      '',
      'Usage:',
      '  rawnode-http doctor [--json] [--root <path>]',
      '  rawnode-http profile [compat|safe|strict|enterprise|ultra]',
      '  rawnode-http routes <app-module> [--json] [--manifest]',
      '  rawnode-http route:explain <app-module> <method> <url> [--json]',
      '',
    ].join('\n'));
    return 0;
  }

  throw Object.assign(new Error(`Unknown command '${command}'. Run rawnode-http help.`), { code: 'HTTP_CLI_UNKNOWN_COMMAND' });
}
