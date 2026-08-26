'use strict';

// src/console/commands/MakeControllerCommand.js


import { Command } from '../Command.js';
import fs from 'node:fs/promises';
import path from 'node:path';

export class MakeControllerCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'make:controller {name}';
    this.description = 'Create a new controller class';
  }

  async handle() {
    const name = this.argument('name');
    if (!name) throw new Error('Controller name is required');

    // Resolve path: app/Http/Controllers/Name.js
    const fileName = name.endsWith('Controller') ? name : `${name}Controller`;
    const filePath = path.join(this.app.basePath, 'app', 'Http', 'Controllers', `${fileName}.js`);

    try {
      // Check if exists
      await fs.access(filePath);
      this.error(`Controller [${fileName}] already exists!`);
      return;
    } catch {
      // File doesn't exist, continue
    }

    const template = `export class ${fileName} {
  async index(request, response) {
    return response.json({ message: 'Hello from ${fileName}' });
  }
}
`;

    await fs.writeFile(filePath, template);
    this.info(`Controller [${fileName}] created successfully.`);
  }
}