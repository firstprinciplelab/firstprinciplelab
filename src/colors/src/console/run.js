'use strict';

import Colors from '../../index.js';
import { DoctorCommand } from './commands/DoctorCommand.js';
import { CapabilitiesCommand } from './commands/CapabilitiesCommand.js';
import { DemoCommand } from './commands/DemoCommand.js';
import { InspectCommand } from './commands/InspectCommand.js';
import { ThemeValidateCommand } from './commands/ThemeValidateCommand.js';
import { BenchmarkCommand } from './commands/BenchmarkCommand.js';

function parseArgs(args) {
  const positional = [];
  const options = Object.create(null);
  for (let index = 0; index < args.length; index++) {
    const value = args[index];
    if (!value.startsWith('--')) { positional.push(value); continue; }
    const equal = value.indexOf('=');
    if (equal !== -1) {
      options[value.slice(2, equal)] = value.slice(equal + 1);
      continue;
    }
    const key = value.slice(2);
    const next = args[index + 1];
    if (next != null && !next.startsWith('--')) {
      options[key] = next;
      index++;
    } else options[key] = true;
  }
  return { positional, options };
}

function bool(value) {
  if (value === true) return true;
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').toLowerCase());
}

function normalizedOptions(options) {
  const output = { ...options };
  for (const key of ['json', 'imports', 'syntax', 'hex', 'compact']) if (key in output) output[key] = bool(output[key]);
  return output;
}

function print(value, options = {}) {
  if (typeof value === 'string' && options.json !== true) {
    process.stdout.write(`${value}${value.endsWith('\n') ? '' : '\n'}`);
    return;
  }
  process.stdout.write(`${JSON.stringify(value, null, options.compact ? 0 : 2)}\n`);
}

function help() {
  return `RawNode Colors Enterprise CLI\n\nUsage:\n  rawnode-colors doctor [--imports] [--syntax] [--json]\n  rawnode-colors capabilities [--json]\n  rawnode-colors demo [--level=0|1|2|3] [--width=72]\n  rawnode-colors inspect <text> [--hex] [--json]\n  rawnode-colors theme:validate [theme] [--json]\n  rawnode-colors benchmark [--iterations=250000] [--rounds=3] [--warmup=10000] [--json]\n  rawnode-colors help\n`;
}

export async function runCli(argv = process.argv.slice(2), context = {}) {
  const { positional, options: rawOptions } = parseArgs(argv);
  const options = normalizedOptions(rawOptions);
  const command = positional.shift() || 'help';
  const colors = context.colors || Colors;
  let result;

  switch (command) {
    case 'help':
    case '--help':
    case '-h':
      result = help();
      break;
    case 'doctor':
      result = await new DoctorCommand(colors, { root: context.root || process.cwd() }).handle(options);
      break;
    case 'capabilities':
      result = await new CapabilitiesCommand(colors).handle(options);
      break;
    case 'demo':
      result = await new DemoCommand(colors).handle(options);
      break;
    case 'inspect':
      result = await new InspectCommand(colors).handle(positional.join(' '), options);
      break;
    case 'theme:validate':
      result = await new ThemeValidateCommand(colors).handle(positional[0] || null, options);
      break;
    case 'benchmark':
      result = await new BenchmarkCommand(colors).handle(options);
      break;
    default:
      throw new Error(`Unknown command '${command}'.\n\n${help()}`);
  }

  if (context.print !== false) print(result, options);
  return result;
}

export default runCli;
