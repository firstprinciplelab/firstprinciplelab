'use strict';

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = async (path) => readFile(new URL(path, root), 'utf8');

const runtime = await read('public/assets/js/rawnode-sdspa.js');
const docs = await read('public/assets/js/rawnode-docs.js');
const adapter = await read('public/assets/js/rawnode-vuexy-sdspa.js');
const layout = await read('resources/views/layouts/docs.rnv');
const responsePatch = await read('patches/Response.docs.replacement.js');
const protocol = await read('src/http/sdspa/SdspaProtocol.js');
const browserSuite = await read('tests/browser/sdspa-acceptance.js');

assert.match(runtime, /navigationSequence/);
assert.match(runtime, /AbortController/);
assert.match(runtime, /assertCurrent/);
assert.match(runtime, /commitQueue/);
assert.match(runtime, /unmountCurrent/);
assert.match(runtime, /mountModules/);
assert.match(runtime, /mountInitialPage/);
assert.match(runtime, /awaitWithTimeout/);
assert.match(runtime, /waitForCriticalImages/);
assert.match(runtime, /criticalBackgroundAttr/);
assert.match(runtime, /registerPageModule/);
assert.match(runtime, /registerInitializer/);
assert.match(runtime, /event\('page:ready'/);
assert.match(runtime, /data-rn-asset-scope/);
assert.match(runtime, /modulepreload/);
assert.match(runtime, /integrity/);
assert.match(runtime, /crossorigin/);
assert.match(runtime, /nonce/);
assert.match(runtime, /responseUrl/);
assert.match(runtime, /normalizeDomUrls/);
assert.match(runtime, /extractExecutableScripts/);
assert.doesNotMatch(runtime, /incomingTarget\.querySelectorAll\?\.\('script'\)/);
assert.match(runtime, /rollbackPreparedAssets/);
assert.match(runtime, /layoutMismatchStrategy/);
assert.match(runtime, /SDSPA_STALE_NAVIGATION/);
assert.match(runtime, /scriptsExecuted/);
assert.match(runtime, /initializersExecuted/);
assert.match(runtime, /cleanupHooksExecuted/);

assert.match(docs, /const RUNTIME_VERSION = 10/);
assert.match(docs, /async function mount/);
assert.match(docs, /async function unmount/);
assert.match(docs, /registerPageModule\('docs'/);
assert.match(docs, /__rawnodeSdspaPageModules/);
assert.match(docs, /#app\[data-rn-docs-skin\]/);
assert.match(docs, /article enhancement/);

assert.match(adapter, /rawnode:sdspa:page:ready/);
assert.doesNotMatch(adapter, /rawnode:sdspa:assets:loaded/);

assert.match(layout, /data-rn-page-modules="docs/);
assert.match(layout, /data-rn-page-module="docs"/);
assert.match(layout, /"waitForStyles": true/);
assert.match(layout, /"modulesRequired": true/);
assert.match(layout, /20260721\.12/);
assert.match(layout, /meta\.styles/);
assert.match(layout, /meta\.scripts/);
assert.match(layout, /meta\.modules/);

assert.match(responsePatch, /setSdspaHeaders/);
assert.match(responsePatch, /toSdspaPayload/);
assert.match(responsePatch, /pageModules/);
assert.match(responsePatch, /sdspaRegions/);
assert.match(protocol, /SDSPA_MANIFEST_ID/);
assert.match(protocol, /htmlAttributes/);
assert.match(protocol, /bodyAttributes/);
assert.match(protocol, /PAGE_MODULES/);
assert.match(protocol, /BUILD/);

for (const phrase of [
  'asset page: CSS, classic JS, ESM mount, Markdown, image',
  'cleanup and neutral destination',
  'destination-relative assets',
  'repeated navigation and duplicate prevention',
  'rapid consecutive navigation and stale-response prevention',
  'browser back and forward',
  'stylesheet failure before DOM commit',
  'script failure is traced and recoverable',
  'missing required page module',
  'layout incompatibility declaration',
]) {
  assert.match(
    browserSuite,
    new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
  );
}

console.log('RawNode SDSPA static lifecycle contract passed.');
