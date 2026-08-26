"use strict";

// src/console/commands/MakeJobCommand.js

import { Command } from "../Command.js";
import fs from "node:fs/promises";
import path from "node:path";

export class MakeJobCommand extends Command {
    constructor(app) {
        super(app);
        this.signature = "make:job {name}";
        this.description = "Create a new background job class";
    }

    async handle() {
        const name = this.argument("name");
        if (!name) {
            throw new Error("Job name is required");
        }

        // Sanitize class name
        const className = name.replace(/[^A-Za-z0-9_]/g, "");
        if (!className) {
            throw new Error("Invalid job class name");
        }

        // Resolve path: app/Jobs/ClassName.js
        const filePath = path.join(
            this.app.rootPath,
            "app",
            "Jobs",
            className + ".js"
        );

        // Check if file already exists
        try {
            await fs.access(filePath);
            this.error(`Job [${className}] already exists!`);
            return;
        } catch {
            // File does not exist, continue
        }

        const template = `'use strict';

export default class ${className} {
    /**
     * Execute the job.
     *
     * @param {Object} payload
     * @param {Object} context
     */
    async handle(payload = {}, context = {}) {
        // Job logic here
    }
}
`;

        // Ensure directory exists
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        await fs.writeFile(filePath, template, "utf8");

        this.info(`Job [${className}] created successfully.`);
    }
}
