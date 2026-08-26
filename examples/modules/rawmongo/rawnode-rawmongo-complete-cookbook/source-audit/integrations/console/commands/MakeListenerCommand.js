'use strict';

// src/console/commands/MakeListenerCommand.js

import { Command } from "../Command.js";
import {
  ensureDir,
  assertNotExists,
  normalizeName,
  resolveAppRoot,
  parseFlags,
} from "../utils/GeneratorUtils.js";
import fs from "node:fs/promises";
import path from "node:path";

function toClassName(input) {
  const s = String(input || "")
    .replace(/\.js$/i, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim();

  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NewListener";

  let out = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("");
  if (/^[0-9]/.test(out)) out = "L" + out;
  return out;
}

function renderClassListener({ relPath, className }) {
  return `'use strict';

// ${relPath}

/**
 * Listener classes are loaded by EventServiceProvider from config/events.js.
 *
 * Example config entry:
 *   listeners: {
 *     'user:registered': ['@listeners/${className}'],
 *   }
 */
export default class ${className} {
  constructor(app) {
    this.app = app;
  }

  async handle(event, ...args) {
    // If you dispatch Event objects:
    //   events.dispatch(new SomeEvent({ ... }))
    // your listener receives (eventObject)
    //
    // For pattern listeners ("user:**"), you may receive:
    //   (eventName, eventObject, ...args)

    // console.log('[${className}]', event, args);
  }
}
`;
}

function renderFnListener({ relPath, fnName }) {
  return `'use strict';

// ${relPath}

/**
 * Function listener (supported by EventServiceProvider):
 *   listeners: { 'user:registered': ['@listeners/${fnName}'] }
 */
export default async function ${fnName}(event, ...args) {
  // console.log('[${fnName}]', event, args);
}
`;
}

export class MakeListenerCommand extends Command {
  signature = "make:listener {name}";
  description = "Create a new listener in app/Listeners (use --fn to generate a function listener).";


  async handle() {
  const name = this.argument("name");
  if (!name) {
    return this.error("Listener name is required. Example: make:listener SendWelcomeEmail");
  }

  const argv = process.argv.slice(2);
  const flags = parseFlags(argv);

  const asFn = !!(flags["--fn"] || flags["--function"]);

  const normalized = normalizeName(name);
  const parts = normalized.split("/").filter(Boolean);

  const rawBase = parts.pop();
  const className = toClassName(rawBase);
  const dirParts = parts.map(toClassName);

  const appRoot = resolveAppRoot(this.app);
  const outDir = path.join(appRoot, "app", "Listeners", ...dirParts);

  await ensureDir(outDir);

  const filePath = path.join(outDir, `${className}.js`);
  await assertNotExists(filePath);

  const relPath = path.relative(appRoot, filePath).replace(/\\/g, "/");
  const code = asFn
    ? renderFnListener({ relPath, fnName: className })
    : renderClassListener({ relPath, className });

  await fs.writeFile(filePath, code, "utf8");
  this.info(`Listener created: ${relPath}`);
  this.info(`config shortcut: '@listeners/${className}'`);
}


  async handleOLD(name) {
    if (!name) return this.error("Listener name is required. Example: make:listener SendWelcomeEmail");

    const argv = process.argv.slice(2);
    const flags = parseFlags(argv);

    const asFn = !!(flags["--fn"] || flags["--function"]);

    const normalized = normalizeName(name);
    const parts = normalized.split("/").filter(Boolean);

    const rawBase = parts.pop();
    const className = toClassName(rawBase);
    const dirParts = parts.map(toClassName);

    const appRoot = resolveAppRoot(this.app);
    const outDir = path.join(appRoot, "app", "Listeners", ...dirParts);

    await ensureDir(outDir);

    const filePath = path.join(outDir, `${className}.js`);
    await assertNotExists(filePath);

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, "/");
    const code = asFn
      ? renderFnListener({ relPath, fnName: className })
      : renderClassListener({ relPath, className });

    await fs.writeFile(filePath, code, "utf8");
    this.info(`✓ Listener created: ${relPath}`);
    this.info(`  config shortcut: '@listeners/${className}'`);
  }
}
