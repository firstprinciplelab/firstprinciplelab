"use strict";

// src/console/commands/MakeComponentCommand.js

import { Command } from "../Command.js";
import path from "node:path";
import fs from "node:fs/promises";

import { resolveAppRoot, normalizeName, ensureDir, assertNotExists } from "../utils/GeneratorUtils.js";

export class MakeComponentCommand extends Command {
    constructor(app) {
        super(app);
        this.signature = "make:component {name}";
        this.description = "Create a new view component (.rnv)";
    }

    async handle() {
        const name = this.argument("name");
        if (!name) {
            throw new Error("Component name is required");
        }

        const normalized = normalizeName(name);
        const appRoot = resolveAppRoot(this.app);

        const filePath = path.join(appRoot, "resources", "views", "components", `${normalized}.rnv`);

        await ensureDir(filePath);
        await assertNotExists(filePath, `Component [${normalized}.rnv]`);

        const template = `<div>
    {{ $slot }}
</div>
`;

        await fs.writeFile(filePath, template, "utf8");

        // this.info(`Component [components/${normalized}.rnv] created successfully.`);

        this.success(`Component [components/${normalized}.rnv] created successfully.`);
        //  this.section(`Component [components/${normalized}.rnv] created successfully.`);
    }
}
