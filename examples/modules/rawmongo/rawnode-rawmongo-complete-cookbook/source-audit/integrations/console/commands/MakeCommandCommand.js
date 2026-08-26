"use strict";

// src/console/commands/MakeCommandCommand.js

import { Command } from "../Command.js";
import fs from "node:fs/promises";
import path from "node:path";

export class MakeCommandCommand extends Command {
    constructor(app) {
        super(app);
        this.signature = "make:command {name}";
        this.description = "Create a new console command";
    }

    async handle() {
        const name = this.argument("name");
        if (!name) {
            throw new Error("Command name is required");
        }

        // Sanitize class name
        const className = name.replace(/[^A-Za-z0-9_]/g, "");
        if (!className) {
            throw new Error("Invalid command class name");
        }

        // Enforce Command suffix (convention, not magic)
        const finalClassName = className.endsWith("Command")
            ? className
            : className + "Command";

        // Resolve path: src/console/commands/FinalClassName.js
        const filePath = path.join(
            this.app.rootPath,
            "src",
            "console",
            "commands",
            finalClassName + ".js"
        );

        // Check if file already exists
        try {
            await fs.access(filePath);
            this.error(`Command [${finalClassName}] already exists!`);
            return;
        } catch {
            // File does not exist, continue
        }

        const template = `'use strict';

// src/console/commands/${finalClassName}.js

import { Command } from "../Command.js";

export class ${finalClassName} extends Command {
    constructor(app) {
        super(app);
        this.signature = "${this._deriveSignature(name)}";
        this.description = "Describe what this command does";
    }

    async handle() {
        // Implement command logic here
        this.info("Command executed successfully.");
    }
}
`;

        // Ensure directory exists
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        await fs.writeFile(filePath, template, "utf8");

        this.info(`Command [${finalClassName}] created successfully.`);
    }

    /**
     * Convert class name into a reasonable default signature.
     * Example:
     *   ClearCacheCommand -> clear:cache
     *   SendEmailsCommand -> send:emails
     */
    _deriveSignature(name) {
        return name
            .replace(/Command$/, "")
            .replace(/([a-z0-9])([A-Z])/g, "$1:$2")
            .toLowerCase();
    }
}
