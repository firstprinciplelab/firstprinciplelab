'use strict';

import { DoctorCommand } from './commands/DoctorCommand.js';
import { CapabilitiesCommand } from './commands/CapabilitiesCommand.js';
import { DemoCommand } from './commands/DemoCommand.js';
import { InspectCommand } from './commands/InspectCommand.js';
import { ThemeValidateCommand } from './commands/ThemeValidateCommand.js';
import { BenchmarkCommand } from './commands/BenchmarkCommand.js';

function normalizeInvocation(value = {}) {
  if (!value || typeof value !== 'object') return { args: [], options: {} };
  const args = Array.isArray(value.args)
    ? value.args
    : Array.isArray(value.arguments)
      ? value.arguments
      : [];
  const options = value.options && typeof value.options === 'object'
    ? value.options
    : value;
  return { args, options };
}

function defineCommand(signature, description, handler) {
  return Object.freeze({
    signature,
    description,
    namespace: 'colors',
    async handle(input = {}) {
      const invocation = normalizeInvocation(input);
      return handler(invocation);
    },
  });
}

/**
 * Framework-neutral RawNode command objects. They expose only signature,
 * description, namespace, and handle(), so they can be registered by the
 * framework CommandRegistry without importing a console base class.
 */
export function createColorsFrameworkCommands(colors, options = {}) {
  const root = options.root || process.cwd();

  return Object.freeze([
    defineCommand(
      'colors:doctor {--imports} {--syntax} {--json}',
      'Validate RawNode Colors health, entry points, syntax, imports, and lifecycle risks.',
      ({ options: commandOptions }) => new DoctorCommand(colors, { root }).handle(commandOptions),
    ),
    defineCommand(
      'colors:capabilities {--json}',
      'Display terminal, Unicode, hyperlink, and color-level capabilities.',
      () => new CapabilitiesCommand(colors).handle(),
    ),
    defineCommand(
      'colors:demo {--level=} {--width=}',
      'Render a capability-aware RawNode Colors feature demonstration.',
      ({ options: commandOptions }) => new DemoCommand(colors).handle(commandOptions),
    ),
    defineCommand(
      'colors:inspect {value?} {--hex} {--json}',
      'Inspect ANSI sequences, terminal safety decisions, and visible width.',
      ({ args, options: commandOptions }) => new InspectCommand(colors).handle(
        args[0] ?? commandOptions.value ?? '',
        commandOptions,
      ),
    ),
    defineCommand(
      'colors:theme:validate {theme?} {--json}',
      'Validate one semantic theme or every registered theme.',
      ({ args, options: commandOptions }) => new ThemeValidateCommand(colors).handle(
        args[0] ?? commandOptions.theme ?? null,
      ),
    ),
    defineCommand(
      'colors:benchmark {--iterations=} {--rounds=} {--warmup=}',
      'Run the built-in styling, formatting, rendering, color, and Unicode microbenchmark.',
      ({ options: commandOptions }) => new BenchmarkCommand(colors).handle(commandOptions),
    ),
  ]);
}

export default createColorsFrameworkCommands;
