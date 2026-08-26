'use strict';

// src/console/commands/DbSeedCommand.js

import { Command } from '../Command.js';
import {
  normalizeName,
  resolveAppRoot,
  parseFlags,
} from '../utils/GeneratorUtils.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/* ---------------- helpers ---------------- */

function toSeedClassName(input) {
  const s = String(input || '')
    .replace(/\.js$/i, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim();

  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Seed';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'S' + out;
  return out.endsWith('Seed') ? out : out + 'Seed';
}

async function walkSeeds(dir) {
  const out = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });

  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...await walkSeeds(full));
    } else if (e.isFile() && e.name.endsWith('Seed.js')) {
      out.push(full);
    }
  }
  return out;
}

async function loadSeed(filePath) {
  const url = pathToFileURL(filePath).href;
  const mod = await import(url);
  return mod.default || mod;
}

/* ---------------- command ---------------- */

export class DbSeedCommand extends Command {
  signature = 'db:seed {name?}';
  description = 'Execute database seeds';

  async handle() {
    const flags = parseFlags(process.argv.slice(2));
    const runAll = !!flags['--all'];
    const dryRun = !!flags['--dry'];

    const appRoot = resolveAppRoot(this.app);
    const seedsRoot = path.join(appRoot, 'app', 'Seeds');

    // The kernel has already selected the database provider graph. This
    // fallback is only for direct programmatic command construction.
    await this.resolveCapability('mongo', { providers: ['MongoServiceProvider', 'BSONServiceProvider'] });

    if (runAll) {
      // ---- run all seeds ----
      let files;
      try {
        files = await walkSeeds(seedsRoot);
      } catch {
        return this.error('No seeds directory found.');
      }

      if (files.length === 0) {
        return this.info('No seeds found.');
      }

      this.info(`Found ${files.length} seed(s).`);

      let executed = 0;
      for (const file of files) {
        const rel = path.relative(appRoot, file).replace(/\\/g, '/');
        this.line(`→ ${rel}`);

        if (dryRun) continue;

        const SeedClass = await loadSeed(file);
        const seed = new SeedClass(this.app);

        if (typeof seed.run !== 'function') {
          this.warn(`  Skipped (no run() method)`);
          continue;
        }

        await seed.run();
        executed++;
      }

      if (!dryRun) {
        this.info(`Executed ${executed} seed(s).`);
      } else {
        this.info('Dry run complete.');
      }

      return;
    }

    // ---- run single seed ----
    const name = this.argument('name');
    if (!name) {
      return this.error('Seed name required unless --all is used.');
    }

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const className = toSeedClassName(rawBase);
    const filePath = path.join(
      seedsRoot,
      ...parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)),
      `${className}.js`
    );

    try {
      await fs.access(filePath);
    } catch {
      return this.error(`Seed not found: ${className}.js`);
    }

    const rel = path.relative(appRoot, filePath).replace(/\\/g, '/');
    this.info(`Running seed: ${rel}`);

    if (dryRun) {
      this.info('Dry run complete.');
      return;
    }

    const SeedClass = await loadSeed(filePath);
    const seed = new SeedClass(this.app);

    if (typeof seed.run !== 'function') {
      return this.error('Seed does not implement run()');
    }

    await seed.run();
    this.info('Seed executed successfully.');
  }
}
