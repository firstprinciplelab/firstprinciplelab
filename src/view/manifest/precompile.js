'use strict';

// src/view/manifest/precompile.js

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { compileWithMeta, COMPILER_VERSION } from '../compiler/index.js';
import { DIRECTIVES_VERSION } from '../compiler/directives.js';
import { ViewManifest } from './ViewManifest.js';

function normalizeViewNameFromPath(filePath, root) {
  const rel = relative(root, filePath).replace(/\\/g, '/').replace(/\.rnv$/i, '');
  return rel.replace(/\//g, '.');
}
function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
function portable(base, file) { return relative(base, file).replace(/\\/g, '/'); }

async function* walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name));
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
  return Array.from(out).sort();
}

function wrapSsrModule(compiled, meta) {
  const code = String(compiled.code || 'return "";');
  return `'use strict';\n\nexport const meta = ${JSON.stringify(meta, null, 2)};\n\nexport default async function render(data, escape) {\n${code}\n}\n`;
}

function normalizeTargets(value) {
  const source = Array.isArray(value) ? value : String(value || 'ssr,dom').split(',');
  return Array.from(new Set(source.map((entry) => String(entry).trim()).filter((entry) => entry === 'ssr' || entry === 'dom')));
}

/** Build portable immutable SSR/DOM artifacts and atomically publish manifest v2. */
export async function precompileViews(options = {}) {
  const root = resolve(options.root || 'resources/views');
  const outDir = resolve(options.outDir || 'storage/framework/views');
  const manifestPath = resolve(options.manifestPath || `${outDir}/manifest.json`);
  const manifestDir = dirname(manifestPath);
  const targets = normalizeTargets(options.targets || ['ssr', 'dom']);
  const compiler = options.compiler || 'ir';
  const hydrate = options.hydrate !== false;
  const buildId = String(options.buildId || `${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`);
  const generationDir = resolve(outDir, 'generations', buildId);
  const manifest = {
    schemaVersion: 2,
    version: 'rawnode-view-manifest:v2',
    root: portable(manifestDir, root),
    createdAt: new Date().toISOString(),
    buildId,
    compilerVersion: COMPILER_VERSION,
    compilerAbi: COMPILER_VERSION,
    directivesVersion: DIRECTIVES_VERSION,
    views: Object.create(null),
  };

  await mkdir(generationDir, { recursive: true });
  await mkdir(manifestDir, { recursive: true });

  for await (const filePath of walk(root)) {
    options.signal?.throwIfAborted?.();
    const source = await readFile(filePath);
    const raw = source.toString('utf8');
    const viewName = normalizeViewNameFromPath(filePath, root);
    const hash = sha256(source);
    const dependencies = extractDependencies(raw);
    const artifacts = Object.create(null);

    for (const target of targets) {
      options.signal?.throwIfAborted?.();
      const compileOptions = { compiler, target, hydrate };
      const compiled = compileWithMeta(raw, compileOptions);
      const key = `${compiler}:${target}:${hydrate ? 1 : 0}`;
      const artifactFile = resolve(generationDir, `${viewName}.${key.replace(/:/g, '.')}.${hash.slice(0, 12)}.mjs`);
      await mkdir(dirname(artifactFile), { recursive: true });
      const payload = target === 'dom'
        ? String(compiled.code || '')
        : wrapSsrModule(compiled, {
            schemaVersion: 2,
            buildId,
            viewName,
            file: portable(root, filePath),
            hash,
            target,
            compiler,
            hydrate,
            dependencies,
            compilerMeta: compiled.meta || {},
          });
      const payloadBytes = Buffer.from(payload, 'utf8');
      await writeFile(artifactFile, payloadBytes);
      artifacts[key] = {
        path: portable(manifestDir, artifactFile),
        hash: sha256(payloadBytes),
        target,
        compiler,
        hydrate,
        bytes: payloadBytes.byteLength,
        meta: compiled.meta || {},
      };
    }

    manifest.views[viewName] = {
      file: portable(root, filePath),
      hash,
      bytes: source.byteLength,
      dependencies,
      artifacts,
    };
  }

  const verifier = new ViewManifest(manifest, {
    path: manifestPath,
    root,
    verification: {
      verifyIntegrity: true,
      verifyBytes: true,
      strictCompatibility: true,
      allowV1: false,
      enforceRoot: true,
      allowedRoots: [generationDir],
      maxArtifactBytes: options.maxArtifactBytes || 64 * 1024 * 1024,
    },
  });
  const verification = await verifier.verify({ throwOnError: true });
  const temporary = `${manifestPath}.${buildId}.tmp`;
  await writeFile(temporary, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  await rename(temporary, manifestPath);

  return { manifestPath, generationDir, buildId, manifest, verification };
}

export default precompileViews;
