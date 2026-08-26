#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const options = parseArgs(process.argv.slice(2));
const root = path.resolve(options.root || process.cwd());
const json = bool(options.json, false);

try {
  const configModule = await import(pathToFileURL(path.join(root, 'config/docs.js')).href);
  const { DocsCatalog } = await import(pathToFileURL(path.join(root, 'app/Services/Docs/DocsCatalog.js')).href);
  const { DocsManifest } = await import(pathToFileURL(path.join(root, 'app/Services/Docs/DocsManifest.js')).href);
  const config = configModule.default || configModule;
  const catalog = new DocsCatalog(config);
  const manifestService = new DocsManifest({ root, config, catalog });
  const manifest = await manifestService.build();
  manifestService.validate(manifest);
  const search = buildSearch(catalog, config, manifest);

  const manifestFile = path.resolve(root, config.manifestPath);
  const searchFile = path.resolve(root, config.searchIndexPath);
  await writeJsonAtomic(manifestFile, manifest);
  await writeJsonAtomic(searchFile, search);

  const result = {
    ok: true,
    root,
    pages: manifest.pages.length,
    manifest: relative(root, manifestFile),
    searchIndex: relative(root, searchFile),
    buildId: manifest.buildId,
    integrity: manifest.integrity,
    searchIntegrity: search.integrity,
  };
  output(result, json);
} catch (error) {
  output({ ok: false, error: serializeError(error) }, true, process.stderr);
  process.exitCode = 1;
}

function buildSearch(catalog, config, manifest) {
  const hashes = new Map(manifest.pages.map((page) => [page.id, page.contentHash]));
  const entries = catalog.list().slice(0, config.search?.maxIndexEntries || 10_000).map((page) => ({
    id: page.id,
    version: page.version,
    locale: page.locale,
    title: page.title,
    description: page.description,
    section: page.sectionTitle,
    href: page.route,
    keywords: page.keywords,
    contentHash: hashes.get(page.id) || null,
    terms: normalize(`${page.title} ${page.description} ${page.sectionTitle} ${page.keywords.join(' ')}`).split(' ').filter(Boolean),
  }));
  const value = {
    schemaVersion: 1,
    buildId: config.shellBuildId,
    generatedAt: config.buildTimestamp || new Date().toISOString(),
    entries,
  };
  value.integrity = sha256(stableJson(value));
  return value;
}

function parseArgs(argv) {
  const out = Object.create(null);
  for (let index = 0; index < argv.length; index++) {
    const token = String(argv[index]);
    if (!token.startsWith('--')) continue;
    const equal = token.indexOf('=');
    if (equal !== -1) { out[token.slice(2, equal)] = token.slice(equal + 1); continue; }
    const key = token.slice(2);
    const next = argv[index + 1];
    if (next !== undefined && !String(next).startsWith('--')) { out[key] = next; index++; }
    else out[key] = true;
  }
  return out;
}
function bool(value, fallback = false) { return value == null ? fallback : value === true || ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase()); }
function normalize(value) { return String(value || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9._-]+/g, ' ').trim(); }
function sha256(value) { return createHash('sha256').update(String(value)).digest('hex'); }
function stableJson(value) { return JSON.stringify(sortValue(value)); }
function sortValue(value) { if (Array.isArray(value)) return value.map(sortValue); if (!value || typeof value !== 'object') return value; return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortValue(value[key])])); }
async function writeJsonAtomic(file, value) { await mkdir(path.dirname(file), { recursive: true }); const temp = `${file}.${process.pid}.${Date.now()}.tmp`; await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o644 }); await rename(temp, file); }
function relative(root, file) { return path.relative(root, file).split(path.sep).join('/'); }
function serializeError(error) { return { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error), stack: error?.stack || null }; }
function output(value, asJson, stream = process.stdout) { stream.write(asJson ? `${JSON.stringify(value, null, 2)}\n` : `Built ${value.pages} documentation pages.\nManifest: ${value.manifest}\nSearch: ${value.searchIndex}\nIntegrity: ${value.integrity}\n`); }
