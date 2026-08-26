"use strict";

// src/console/commands/MakeLayoutCommand.js
import { parseFlags } from "../utils/GeneratorUtils.js";

import { Command } from "../Command.js";
import fs from "node:fs/promises";
import path from "node:path";

export class MakeLayoutCommand extends Command {
    constructor(app) {
        super(app);
        this.signature = "make:layout {name}";
        this.description = "Create a new layout (.rnv)";
    }

    async handle() {
        const name = this.argument("name");
        if (!name) {
            throw new Error("Layout name is required");
        }

        const rawArgs = process.argv.slice(2);
        // const isBare = rawArgs.includes('--bare');
        const flags = parseFlags(process.argv.slice(2));
        const isBare = !!flags.bare;

        // Normalize name (dot-notation + slashes)
        const normalized = name.replace(/\\/g, "/").replace(/\./g, "/");

        const appRoot = this.app.rootPath || this.app.basePath || process.cwd();

        const layoutsRoot = path.join(appRoot, "resources", "views", "layouts");
        const filePath = path.join(layoutsRoot, `${normalized}.rnv`);
        const dir = path.dirname(filePath);

        await fs.mkdir(dir, { recursive: true });

        // Prevent overwrite
        try {
            await fs.access(filePath);
            this.error(`Layout [${normalized}.rnv] already exists!`);
            return;
        } catch {
            // continue
        }

        let template;

        if (isBare) {
            template = `@yield('content')`;
        } else {
            template = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>@yield('title', 'RawNode')</title>

    @stack('styles')
</head>
<body>

    @yield('content')

    @stack('scripts')
</body>
</html>
`;
        }

        await fs.writeFile(filePath, template, "utf8");

        this.info(`Layout [layouts/${normalized}.rnv] created successfully.`);
    }
}
