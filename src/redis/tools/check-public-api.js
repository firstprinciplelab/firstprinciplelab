#!/usr/bin/env node
'use strict';

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const current = await readFile(path.join(root, 'PUBLIC_API.json'), 'utf8').catch(() => '');
const temporary = await mkdtemp(path.join(tmpdir(), 'rawnode-redis-api-'));
const generated = path.join(temporary, 'PUBLIC_API.json');

try {
  const script = `
    import { readFile, writeFile } from 'node:fs/promises';
    import path from 'node:path';
    import { pathToFileURL } from 'node:url';
    const root = ${JSON.stringify(root)};
    const output = ${JSON.stringify(generated)};
    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    const subpaths = {};
    for (const [subpath, definition] of Object.entries(pkg.exports || {})) {
      const target = typeof definition === 'string' ? definition : definition?.import || definition?.default;
      if (!target || !target.endsWith('.js')) continue;
      const module = await import(pathToFileURL(path.resolve(root, target)).href + '?public-api=check-' + Date.now());
      const names = Object.keys(module).sort();
      const prototypes = {};
      for (const name of names) {
        const value = module[name];
        if (typeof value !== 'function' || !value.prototype) continue;
        const methods = Object.getOwnPropertyNames(value.prototype).filter((method) => method !== 'constructor').sort();
        if (methods.length) prototypes[name] = methods;
      }
      subpaths[subpath] = { target, exports: names, prototypes };
    }
    const manifest = { schemaVersion: 1, package: pkg.name, sourceRevision: 'rawnode-redis@2026-08-28/batch-1', subpaths };
    await writeFile(output, JSON.stringify(manifest, null, 2) + '\\n');
  `;
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error(stderr || `public API generator exited ${code}`)));
  });
  const expected = await readFile(generated, 'utf8');
  if (current !== expected) {
    process.stderr.write('PUBLIC_API.json is missing or stale. Run: node tools/build-public-api.js\n');
    process.exitCode = 1;
  } else {
    const manifest = JSON.parse(current);
    process.stdout.write(`Public API baseline: OK (${Object.keys(manifest.subpaths).length} subpaths)\n`);
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}
