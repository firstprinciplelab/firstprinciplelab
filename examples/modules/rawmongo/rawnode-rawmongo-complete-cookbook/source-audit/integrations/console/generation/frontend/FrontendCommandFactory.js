'use strict';
import { runFrontendOperation } from './FrontendScaffolder.js';
export function defineFrontendCommand(definition) {
  const frozen = Object.freeze({ name: String(definition.name), signature: String(definition.signature || definition.name), description: String(definition.description || ''), aliases: Object.freeze([...(definition.aliases || [])]), operation: definition.operation || 'generate', artifact: definition.artifact || null });
  return class RawNodeFrontendCompatibilityCommand {
    static command = frozen.name; static commandName = frozen.name; static signature = frozen.signature; static description = frozen.description; static aliases = frozen.aliases; static definition = frozen;
    constructor(...dependencies) { this.dependencies = dependencies; this.name = frozen.name; this.command = frozen.name; this.commandName = frozen.name; this.signature = frozen.signature; this.description = frozen.description; this.aliases = frozen.aliases; this.app = dependencies.find((value) => value?.resolve && value?.container) || null; }
    getName() { return frozen.name; } getSignature() { return frozen.signature; } getDescription() { return frozen.description; } getDefinition() { return frozen; } configure() { return frozen; }
    async handle(...args) { return runFrontendOperation(frozen, args, this); } async execute(...args) { return this.handle(...args); } async run(...args) { return this.handle(...args); } async invoke(...args) { return this.handle(...args); }
  };
}
export default defineFrontendCommand;
