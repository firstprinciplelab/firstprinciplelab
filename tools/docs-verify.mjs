#!/usr/bin/env node
'use strict';

import { access, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const options = parseArgs(process.argv.slice(2));
const root = path.resolve(options.root || process.cwd());
const json = bool(options.json, false);
const strictAssets = bool(options['strict-assets'], false);
const checks = [];

try {
  const config = (await import(pathToFileURL(path.join(root, 'config/docs.js')).href)).default;
  const { DocsCatalog } = await import(pathToFileURL(path.join(root, 'app/Services/Docs/DocsCatalog.js')).href);
  const { DocsManifest } = await import(pathToFileURL(path.join(root, 'app/Services/Docs/DocsManifest.js')).href);
  const catalog = new DocsCatalog(config);
  const manifestService = new DocsManifest({ root, config, catalog });
  const manifest = await manifestService.load({ refresh: true });
  check('manifest', manifest.pages.length === catalog.list().length, { pages: manifest.pages.length });

  for (const page of catalog.list()) {
    const absolute = path.join(root, page.sourcePath);
    const info = await stat(absolute);
    check(`source:${page.id}`, info.isFile() && info.size > 0, { file: page.sourcePath, bytes: info.size });
  }

  const docsLayout = await text('resources/views/layouts/live/docs.rnv');
  const docsConfig = await text('config/docs.js');
  const liveConfig = await text('config/live.js');
  const routes = await text('routes/web.js');
  const officialRoutes = await text('routes/official-docs.js');
  const docsModule = await text('resources/assets/js/docs/index.js');
  const pageModule = await text('resources/assets/js/docs/page-module.js');
  const liveClient = await text('resources/assets/js/live.js');
  const liveTransport = await text('resources/assets/js/live/transport/LiveClientTransport.js');
  const sdspaClient = await text('resources/assets/js/rawnode-sdspa.js');

  check('selector:layout', docsLayout.includes('id="rn-docs-layout"') && docsConfig.includes("layoutTarget: '#rn-docs-layout'") && officialRoutes.includes("layoutTarget: '#rn-docs-layout'"), { selector: '#rn-docs-layout', genericLiveDefaultPreserved: liveConfig.includes("layoutTarget: process.env.LIVE_PAGE_LAYOUT_TARGET || '#rn-layout'") });
  check('selector:page', docsLayout.includes('id="app"') && docsConfig.includes("target: '#app'"), { selector: '#app' });
  check('layout:canonical', docsLayout.includes('data-rn-sdspa-shell') && docsLayout.includes("@include('partials.docs.sidebar')"), {});
  check('routes:installed', routes.includes("import { registerOfficialDocsRoutes } from './official-docs.js';") && routes.includes('registerOfficialDocsRoutes(Router);') && officialRoutes.includes('export function registerOfficialDocsRoutes(Router)') && officialRoutes.includes("Router.live('/docs/1.x/live/interactive-example'"), {});
  check('navigation:single-owner', !/new\s+(?:Router|RawSocketClient|WebSocket)\s*\(/.test(await docsBrowserGraph()), {});
  check('transport:canonical', liveClient.includes('LiveClientTransport') && liveTransport.includes('RawSocketClient') && !liveClient.includes('from "./rawFetch.js"'), {});
  check('sdspa:canonical', sdspaClient.includes('RawNode Enterprise SDSPA Navigation Runtime v3') && docsModule.includes('registerPageModule'), {});
  check('page-module:lifecycle', pageModule.includes('async mount') && pageModule.includes('async unmount') && pageModule.includes('raw:updated'), {});
  check('markdown:allowlist', liveConfig.includes('DOCS_MARKDOWN_LIVE_COMPONENTS') && liveConfig.includes("allow: csv('LIVE_MARKDOWN_LIVE_COMPONENT_ALLOW', DOCS_MARKDOWN_LIVE_COMPONENTS)"), {});
  check('vuexy:license-boundary', !docsLayout.includes('../../assets/') && docsLayout.includes("asset('"), {});

  const requiredAssets = [
    'resources/assets/vendor/css/core.css',
    'resources/assets/vendor/js/helpers.js',
    'resources/assets/vendor/js/bootstrap.js',
    'resources/assets/vendor/js/menu.js',
    'resources/assets/js/main.js',
  ];
  const assetStates = [];
  for (const relative of requiredAssets) {
    const exists = await access(path.join(root, relative)).then(() => true).catch(() => false);
    assetStates.push({ file: relative, exists });
  }
  const assetsOk = assetStates.every((entry) => entry.exists);
  check('vuexy:licensed-assets', strictAssets ? assetsOk : true, { strict: strictAssets, assets: assetStates, warning: assetsOk ? null : 'Licensed Vuexy assets were not all present in the validation root.' });

  const failed = checks.filter((entry) => !entry.ok);
  const report = { ok: failed.length === 0, root, pages: catalog.list().length, strictAssets, checks, failed: failed.map((entry) => entry.name) };
  output(report, json);
  if (failed.length) process.exitCode = 1;
} catch (error) {
  output({ ok: false, root, checks, error: serializeError(error) }, true, process.stderr);
  process.exitCode = 1;
}

async function text(relative) { return await readFile(path.join(root, relative), 'utf8'); }
async function docsBrowserGraph() {
  const files = ['index.js', 'page-module.js', 'navigation.js', 'search.js', 'vuexy-adapter.js', 'local-state.js'];
  return (await Promise.all(files.map((file) => text(`resources/assets/js/docs/${file}`)))).join('\n');
}
function check(name, ok, details) { checks.push({ name, ok: ok === true, details }); }
function parseArgs(argv) { const out = {}; for (let i = 0; i < argv.length; i++) { const token = String(argv[i]); if (!token.startsWith('--')) continue; const equal = token.indexOf('='); if (equal !== -1) out[token.slice(2, equal)] = token.slice(equal + 1); else { const key = token.slice(2); const next = argv[i + 1]; if (next !== undefined && !String(next).startsWith('--')) { out[key] = next; i++; } else out[key] = true; } } return out; }
function bool(value, fallback = false) { return value == null ? fallback : value === true || ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase()); }
function serializeError(error) { return { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error), stack: error?.stack || null }; }
function output(value, asJson, stream = process.stdout) { if (asJson) stream.write(`${JSON.stringify(value, null, 2)}\n`); else { for (const entry of value.checks || []) stream.write(` [${entry.ok ? 'ok' : 'fail'}] ${entry.name}\n`); stream.write(value.ok ? `Verified ${value.pages} documentation pages.\n` : `Verification failed: ${(value.failed || []).join(', ')}\n`); } }
