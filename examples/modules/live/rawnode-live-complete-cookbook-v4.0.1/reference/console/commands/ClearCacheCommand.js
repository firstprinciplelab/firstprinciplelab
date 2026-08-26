
// src/console/commands/EventsListCommand.js

import { Command } from '../Command.js';
import { parseFlags } from '../utils/GeneratorUtils.js';

export class ClearCacheCommand extends Command {
    constructor(app) {
        super(app);
        this.signature = "clear:cache";
        this.description = "Describe what this command does";
    }

    async handle() {
        this.info("Command executed successfully.");
    }
}
