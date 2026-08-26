"use strict";

// src/console/commands/MakeViewCommand.js

import { parseFlags } from '../utils/GeneratorUtils.js';
import { Command } from "../Command.js";
import fs from "node:fs/promises";
import path from "node:path";

export class MakeViewCommand extends Command {
    constructor(app) {
        super(app);
        this.signature = "make:view {name}";
        this.description = "Create a new view (.rnv)";
    }

    async handle() {
        const name = this.argument("name");
        if (!name) {
            throw new Error("View name is required");
        }

        // ---------------------------------------------
        // Flag parsing (explicit, zero-magic)
        // ---------------------------------------------
        // const rawArgs = process.argv.slice(2);

        // const isEmpty = rawArgs.includes("--empty");

        // let layout = "app";
        // for (const arg of rawArgs) {
        //     if (arg.startsWith("--layout=")) {
        //         layout = arg.split("=")[1] || layout;
        //     }
        // }

        const flags = parseFlags(process.argv.slice(2));

const isEmpty = !!flags.empty;
const isComponent = !!flags.component;
const layout = flags.layout || 'app';

        // Normalize dot-notation and slashes
        // examples:
        //   home              -> home.rnv
        //   admin.dashboard   -> admin/dashboard.rnv
        //   auth/login        -> auth/login.rnv
        const normalized = name.replace(/\\/g, "/").replace(/\./g, "/");

        //const viewsRoot = path.join(this.app.basePath, 'resources', 'views');
        const appRoot = this.app.rootPath || this.app.basePath || process.cwd();

        // const viewsRoot = path.join(appRoot, "resources", "views");

        // const filePath = path.join(viewsRoot, `${normalized}.rnv`);

        const baseDir = isComponent
  ? path.join(appRoot, 'resources', 'views', 'components')
  : path.join(appRoot, 'resources', 'views');

const filePath = path.join(baseDir, `${normalized}.rnv`);




        const dir = path.dirname(filePath);

        // Ensure directory exists
        await fs.mkdir(dir, { recursive: true });

        // Prevent overwrite
        try {
            await fs.access(filePath);
            this.error(`View [${normalized}.rnv] already exists!`);
            return;
        } catch {
            // ok
        }

        let template;

if (isComponent) {
  template = `<div>
    {{ $slot }}
</div>
`;
} else if (isEmpty) {
  template = `<div>
</div>
`;
} else {
  template = `@extends('layouts.${layout}')

@section('content')
<div>
    <h1>${normalized}</h1>

    <p>
        This view was generated using <strong>raw make:view</strong>.
    </p>
</div>
@endsection
`;
}


//         let template;

//         if (isEmpty) {
//             template = `<div>
// </div>
// `;
//         } else {
//             template = `@extends('layouts.${layout}')

// @section('content')
// <div>
//     <h1>${normalized}</h1>

//     <p>
//         This view was generated using <strong>raw make:view</strong>.
//     </p>
// </div>
// @endsection
// `;
//         }

        await fs.writeFile(filePath, template, "utf8");

        this.info(`View [${normalized}.rnv] created successfully.`);
    }
}
