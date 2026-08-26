'use strict';

// src/console/commands/MakeSubscriberCommand.js

import { Command } from "../Command.js";
import {
  ensureDir,
  assertNotExists,
  normalizeName,
  resolveAppRoot,
} from "../utils/GeneratorUtils.js";
import fs from "node:fs/promises";
import path from "node:path";

function toClassName(input) {
  const s = String(input || "")
    .replace(/\.js$/i, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim();

  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NewSubscriber";

  let out = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("");
  if (/^[0-9]/.test(out)) out = "S" + out;
  return out;
}

function renderSubscriber({ relPath, className }) {
  return `'use strict';

// ${relPath}

/**
 * Event subscriber scaffold.
 *
 * Enable in config/events.js:
 *   export default {
 *     subscribers: [
 *       '#app/Subscribers/${className}.js',
 *     ],
 *   }
 *
 * Your EventServiceProvider calls subscribe(events) if present.
 */
export default class ${className} {
  constructor(app) {
    this.app = app;
  }

  async subscribe(events) {
    // Exact event:
    // events.on('user:registered', (event) => this.onUserRegistered(event));

    // Pattern (glob) listener:
    // events.onPattern('user:**', (eventName, payload) => this.onAnyUserEvent(eventName, payload));

    // Catch-all:
    // events.onAny((eventName, ...args) => this.onAny(eventName, ...args));
  }

  onUserRegistered(event) {
    // ...
  }

  onAnyUserEvent(eventName, payload) {
    // ...
  }

  onAny(eventName, ...args) {
    // ...
  }
}
`;
}

export class MakeSubscriberCommand extends Command {
  signature = "make:subscriber {name}";
  description = "Create a new subscriber in app/Subscribers (register it in config/events.js subscribers: []).";

 async handle() {
  const name = this.argument("name");
  if (!name) {
    return this.error("Subscriber name is required. Example: make:subscriber BillingSubscriber");
  }

  const normalized = normalizeName(name);
  const parts = normalized.split("/").filter(Boolean);

  const rawBase = parts.pop();
  const className = toClassName(rawBase);
  const dirParts = parts.map(toClassName);

  const appRoot = resolveAppRoot(this.app);
  const outDir = path.join(appRoot, "app", "Subscribers", ...dirParts);

  await ensureDir(outDir);

  const filePath = path.join(outDir, `${className}.js`);
  await assertNotExists(filePath);

  const relPath = path.relative(appRoot, filePath).replace(/\\/g, "/");
  const code = renderSubscriber({ relPath, className });

  await fs.writeFile(filePath, code, "utf8");
  this.info(`Subscriber created: ${relPath}`);
  this.info(`add to config/events.js: subscribers: ['#app/Subscribers/${className}.js']`);
}

}
