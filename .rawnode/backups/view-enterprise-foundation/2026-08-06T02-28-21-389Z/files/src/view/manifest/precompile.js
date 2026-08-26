'use strict';

// src/view/manifest/precompile.js

import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, relative, resolve } from 'node:path';

import { compileWithMeta, COMPILER_VERSION } from '../compiler/index.js';
import { DIRECTIVES_VERSION } from '../compiler/directives.js';

function normalizeViewNameFromPath(filePath, root) {
  const rel = relative(root, filePath).replace(/\\/g, '/').replace(/\.rnv$/i, '');
  return rel.replace(/\//g, '.');
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function* walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.isFile() && entry.name.endsWith('.rnv')) yield full;
  }
}

function extractDependencies(source = '') {
  const out = new Set();
  const patterns = [
    /@extends\(\s*['"]([^'"]+)['"]\s*\)/g,
    /@include(?:If|When|Unless|First)?\(\s*['"]([^'"]+)['"]/g,
    /@component\(\s*['"]([^'"]+)['"]/g,
    /@each\(\s*['"]([^'"]+)['"]/g,
    /<x-([a-zA-Z0-9_.:-]+)(?:\s|>|\/)/g,
  ];

  for (const rx of patterns) {
    let match;
    while ((match = rx.exec(source))) {
      const value = match[1];
      if (!value) continue;
      if (rx.source.startsWith('<x-')) out.add(`components.${value.replace(/:/g, '.').replace(/-/g, '-')}`);
      else out.add(value);
    }
  }

  return Array.from(out);
}

function wrapSsrModule(compiled, meta) {
  const code = String(compiled.code || 'return "";');
  const metaJson = JSON.stringify(meta, null, 2);
  return `'use strict';\n\nexport const meta = ${metaJson};\n\nexport default async function render(data, escape) {\n${code}\n}\n`;
}

/**
 * Build immutable SSR/DOM view artifacts and a manifest.
 */
export async function precompileViews(options = {}) {
  const root = resolve(options.root || 'resources/views');
  const outDir = resolve(options.outDir || 'storage/framework/views');
  const targets = options.targets || ['ssr', 'dom'];
  const compiler = options.compiler || 'ir';
  const hydrate = options.hydrate !== false;
  const manifest = {
    version: 'rawnode-view-manifest:v1',
    root,
    createdAt: new Date().toISOString(),
    compilerVersion: COMPILER_VERSION,
    directivesVersion: DIRECTIVES_VERSION,
    views: Object.create(null),
  };

  await mkdir(outDir, { recursive: true });

  for await (const filePath of walk(root)) {
    const raw = await readFile(filePath, 'utf8');
    const viewName = normalizeViewNameFromPath(filePath, root);
    const hash = sha256(raw);
    const dependencies = extractDependencies(raw);
    const artifacts = Object.create(null);

    for (const target of targets) {
      const opts = { compiler, target, hydrate };
      const compiled = compileWithMeta(raw, opts);
      const key = `${compiler}:${target}:${hydrate ? 1 : 0}`;
      const artifactFile = resolve(outDir, `${viewName}.${key.replace(/:/g, '.')}.${hash.slice(0, 12)}.${target === 'dom' ? 'mjs' : 'mjs'}`);
      await mkdir(dirname(artifactFile), { recursive: true });

      const payload = target === 'dom'
        ? String(compiled.code || '')
        : wrapSsrModule(compiled, { viewName, filePath, hash, target, compiler, hydrate, dependencies, compilerMeta: compiled.meta || {} });

      await writeFile(artifactFile, payload, 'utf8');
      artifacts[key] = {
        file: artifactFile,
        hash: sha256(payload),
        target,
        compiler,
        hydrate,
        bytes: Buffer.byteLength(payload),
        meta: compiled.meta || {},
      };
    }

    manifest.views[viewName] = {
      file: filePath,
      hash,
      dependencies,
      artifacts,
    };
  }

  const manifestPath = resolve(options.manifestPath || `${outDir}/manifest.json`);
  await mkdir(dirname(manifestPath), { recursive: true });
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  return { manifestPath, manifest };
}

export default precompileViews;
