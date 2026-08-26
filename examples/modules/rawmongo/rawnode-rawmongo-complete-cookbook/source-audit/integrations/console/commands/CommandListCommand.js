'use strict';

// src/console/commands/CommandListCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, safeResolve } from './LiveCommandSupport.js';

export class CommandListCommand extends Command {
  signature = 'command:list {namespace}';
  description = 'List registered console commands from the provider-aware command registry.';

  async handle() {
    const flags = parseFlags();
    const registry = safeResolve(this.app, 'console.registry') || safeResolve(this.app, 'command.registry');
    if (!registry || typeof registry.list !== 'function') {
      throw new Error('Console command registry is not available. Register ConsoleServiceProvider or patch Kernel.js.');
    }

    await registry.syncFromContainer?.(this.app);

    const namespace = String(this.argument('namespace') || '').trim();
    const includeHidden = flagOn(flags, 'all', 'hidden');
    let commands = registry.list({ includeHidden });

    if (namespace) {
      const n = namespace.toLowerCase();
      commands = commands.filter((cmd) => cmd.namespace === n || cmd.name.startsWith(`${n}:`));
    }

    if (flagOn(flags, 'json')) return commands;

    if (!commands.length) {
      this.warning('No commands registered.');
      return { commands: [] };
    }

    const rows = [['Command', 'Description']];
    for (const cmd of commands) rows.push([cmd.signature || cmd.name, cmd.description || '']);
    this.table(rows);
    return { commands };
  }
}

export default CommandListCommand;
