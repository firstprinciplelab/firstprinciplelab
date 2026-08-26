'use strict';

import { Command } from '../Command.js';

export class ConsoleExtensionsCommand extends Command {
  constructor(app) { super(app); this.signature = 'console:extensions {capability?}'; this.description = 'Inspect registered console extensions and capabilities.'; }
  async handle() {
    const registry = this.app.resolve('console.extensions');
    const capability = this.argument('capability');
    const extensions = capability
      ? registry.forCapability(capability).map((entry) => ({ name: entry.name, capabilities: [...entry.capabilities], priority: entry.priority, owner: entry.owner }))
      : registry.list();
    if (!this.io()?.machine) this.table([['Name', 'Capabilities', 'Priority', 'Owner'], ...extensions.map((entry) => [entry.name, entry.capabilities.join(', '), entry.priority, entry.owner])]);
    return { ok: true, capability: capability || null, count: extensions.length, extensions };
  }
}
export default ConsoleExtensionsCommand;
