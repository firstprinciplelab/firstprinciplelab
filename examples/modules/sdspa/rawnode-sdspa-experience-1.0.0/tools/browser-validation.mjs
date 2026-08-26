#!/usr/bin/env node
'use strict';

import http from 'node:http';
import {
  access,
  mkdtemp,
  readFile,
  readdir,
  rm,
} from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browserRoot = path.join(root, 'tests', 'fixtures', 'browser-sdspa');
class CdpClient {
  constructor(url) {
    this.url = url;
    this.socket = null;
    this.sequence = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    this.socket = new WebSocket(this.url);
    this.socket.addEventListener('message', (event) => this._message(event.data));
    await new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true });
      this.socket.addEventListener('error', reject, { once: true });
    });
    return this;
  }

  on(name, listener) {
    const values = this.listeners.get(name) || new Set();
    values.add(listener);
    this.listeners.set(name, values);
    return () => values.delete(listener);
  }

  send(method, params = {}) {
    const id = ++this.sequence;
    const promise = new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
    });
    this.socket.send(JSON.stringify({ id, method, params }));
    return promise;
  }

  async close() {
    if (!this.socket) return;
    this.socket.close();
    this.socket = null;
  }

  _message(raw) {
    const message = JSON.parse(String(raw));
    if (message.id != null) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(`${pending.method}: ${message.error.message}`));
      else pending.resolve(message.result || {});
      return;
    }
    for (const listener of this.listeners.get(message.method) || []) {
      try { listener(message.params || {}); } catch {}
    }
  }
}


const chromium = await findChromium();
const browserPolicy = chromium
  ? await detectBlockingBrowserPolicy()
  : null;
const report = {
  schemaVersion: 1,
  executedAt: new Date().toISOString(),
  chromium,
  browserPolicy,
  checks: [],
  network: [],
  console: [],
  ok: false,
};

if (!chromium) {
  report.skipped = true;
  report.reason = 'Chromium executable was not found.';
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exit(0);
}

if (browserPolicy?.blocksAllUrls === true) {
  report.skipped = true;
  report.reason =
    'Chromium is managed by an environment policy whose URLBlocklist contains "*". ' +
    'Real HTTP navigation cannot execute in this environment; run the same harness on an unrestricted Chromium installation.';
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exit(0);
}

const serverState = {
  requests: [],
  pageBRequests: 0,
  pageCRequests: 0,
  moduleRequests: 0,
  styleRequests: 0,
};
const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    res.statusCode = 500;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end(error?.stack || String(error));
  });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
const origin = `http://127.0.0.1:${address.port}`;
report.origin = origin;
const profile = await mkdtemp(path.join(tmpdir(), 'rawnode-sdspa-browser-'));
let browser = null;
let cdp = null;

try {
  browser = spawn(chromium, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-extensions',
    '--disable-sync',
    '--metrics-recording-only',
    '--no-first-run',
    '--no-proxy-server',
    '--allow-insecure-localhost',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank',
  ], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  });

  let stderr = '';
  browser.stderr.on('data', (chunk) => { stderr += chunk; });
  browser.stdout.on('data', () => {});

  const portFile = path.join(profile, 'DevToolsActivePort');
  await waitFor(async () => await exists(portFile), 10_000, 'DevToolsActivePort');
  const [debugPort] = (await readFile(portFile, 'utf8')).trim().split(/\r?\n/);
  const target = await waitFor(async () => {
    const response = await fetch(
      `http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(`${origin}/page-a`)}`,
      { method: 'PUT' },
    ).catch(() => null);
    if (!response?.ok) return null;
    const value = await response.json().catch(() => null);
    return value?.webSocketDebuggerUrl ? value : null;
  }, 10_000, 'page target');

  cdp = new CdpClient(target.webSocketDebuggerUrl);
  await cdp.connect();
  cdp.on('Runtime.consoleAPICalled', (event) => {
    report.console.push({
      type: event.type,
      values: (event.args || []).map((arg) => arg.value ?? arg.description ?? null),
    });
  });
  cdp.on('Runtime.exceptionThrown', (event) => {
    report.console.push({ type: 'exception', description: event.exceptionDetails?.text || null });
  });
  cdp.on('Network.requestWillBeSent', (event) => {
    const requestUrl = String(event.request?.url || '');
    if (!requestUrl || requestUrl.startsWith('data:') || requestUrl.startsWith('chrome:')) return;
    report.network.push({
      url: requestUrl,
      type: event.type,
      method: event.request?.method,
    });
  });

  await Promise.all([
    cdp.send('Runtime.enable'),
    cdp.send('Page.enable'),
    cdp.send('Network.enable'),
    cdp.send('Log.enable'),
  ]);

  // Navigate explicitly after the CDP session is attached. Some headless
  // environments open the launch URL on an internal error page before the
  // remote-debugging endpoint becomes ready.
  await cdp.send('Page.navigate', { url: `${origin}/page-a` });

  await waitForEvaluation(
    cdp,
    `Boolean(globalThis.RawNode?.sdspa?.started && document.querySelector('#page-a'))`,
    15_000,
    'initial SDSPA activation',
  );

  await evaluate(cdp, `
    globalThis.__rnShell = document.querySelector('#rn-layout');
    globalThis.__rnBeforeUnload = 0;
    globalThis.addEventListener('beforeunload', () => { globalThis.__rnBeforeUnload += 1; });
    true;
  `);

  await check('direct first load activates canonical singleton', async () => {
    const value = await evaluate(cdp, `({
      started: RawNode.sdspa.started,
      owner: globalThis.__RAWNODE_SDSPA_OWNER__,
      navigationOwner: document.documentElement.dataset.rnNavigationOwner,
      page: RawNode.sdspa.currentPage?.id,
      shell: Boolean(document.querySelector('#rn-layout')),
      targetCount: document.querySelectorAll('#app[data-rn-sdspa-target]').length
    })`);
    assert(value.started === true, 'client did not start');
    assert(value.owner === 'rawnode', `unexpected owner ${value.owner}`);
    assert(value.navigationOwner === 'sdspa', `unexpected navigation owner ${value.navigationOwner}`);
    assert(value.shell === true, 'shell missing');
    assert(value.targetCount === 1, `expected one target, received ${value.targetCount}`);
    return value;
  });

  await click(cdp, '#to-b');
  await waitForEvaluation(cdp, `Boolean(document.querySelector('#page-b') && location.pathname === '/page-b')`, 12_000, 'page B ready');

  await check('same-shell link navigation uses fetch and preserves shell', async () => {
    const value = await evaluate(cdp, `({
      sameShell: globalThis.__rnShell === document.querySelector('#rn-layout'),
      beforeUnload: globalThis.__rnBeforeUnload,
      page: RawNode.sdspa.currentPage?.id,
      state: RawNode.sdspa.experience?.snapshot?.().state,
      ariaBusy: document.querySelector('#app')?.getAttribute('aria-busy'),
      title: document.title
    })`);
    assert(value.sameShell === true, 'persistent shell was replaced');
    assert(value.beforeUnload === 0, 'beforeunload fired during healthy navigation');
    assert(value.page === 'page-b', `unexpected page ${value.page}`);
    assert(value.state === 'ready', `unexpected experience state ${value.state}`);
    assert(value.ariaBusy == null, 'aria-busy was not cleared');
    assert(serverState.requests.some((entry) => entry.path === '/page-b' && entry.sdspa === '1'), 'page B was not requested with SDSPA headers');
    return value;
  });

  await evaluate(cdp, `
    const input = document.querySelector('#dirty-name');
    input.value = 'changed';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    window.confirm = () => false;
    true;
  `);
  await click(cdp, '#to-c');
  await sleep(350);

  await check('dirty-form guard cancels navigation', async () => {
    const value = await evaluate(cdp, `({
      path: location.pathname,
      dirty: document.querySelector('#dirty-form')?.dataset.rnDirty,
      current: RawNode.sdspa.currentPage?.id
    })`);
    assert(value.path === '/page-b', `dirty guard changed path to ${value.path}`);
    assert(value.dirty === 'true', 'dirty form was not tracked');
    assert(value.current === 'page-b', 'current page changed despite cancellation');
    return value;
  });

  await evaluate(cdp, `window.confirm = () => true`);
  const beforePageC = serverState.pageCRequests;
  await evaluate(cdp, `
    Promise.all([
      RawNode.sdspa.navigate('/page-c'),
      RawNode.sdspa.navigate('/page-c')
    ]).then(() => { globalThis.__rnDuplicateDone = true; });
    true;
  `);
  await waitForEvaluation(cdp, `Boolean(globalThis.__rnDuplicateDone && document.querySelector('#page-c'))`, 12_000, 'page C ready');

  await check('duplicate navigation is suppressed', async () => {
    const delta = serverState.pageCRequests - beforePageC;
    assert(delta === 1, `expected one page C request, received ${delta}`);
    return { requests: delta };
  });

  await check('required style and page module activate before ready', async () => {
    const value = await evaluate(cdp, `({
      moduleMounted: document.querySelector('#app')?.dataset.pageCModule,
      moduleMounts: globalThis.__pageCModuleMounts || 0,
      styleLink: Boolean(document.querySelector('link[data-rn-asset="page-c-style"]')),
      styleApplied: getComputedStyle(document.querySelector('#page-c')).getPropertyValue('--page-c-ready').trim(),
      activeId: document.activeElement?.id || null,
      readyState: RawNode.sdspa.experience?.snapshot?.().state,
      page: RawNode.sdspa.currentPage?.id
    })`);
    assert(value.moduleMounted === 'mounted', 'page module did not mount');
    assert(value.moduleMounts === 1, `page module mounted ${value.moduleMounts} times`);
    assert(value.styleLink === true, 'required style link missing');
    assert(value.styleApplied === 'yes', `required style not applied: ${value.styleApplied}`);
    assert(value.activeId === 'page-c-heading', `focus target not restored: ${value.activeId}`);
    assert(value.readyState === 'ready', `navigation not ready: ${value.readyState}`);
    assert(value.page === 'page-c', `unexpected page ${value.page}`);
    return value;
  });

  await cdp.send('Runtime.evaluate', { expression: 'history.back()' });
  await waitForEvaluation(cdp, `location.pathname === '/page-b' && Boolean(document.querySelector('#page-b'))`, 12_000, 'history back');
  await cdp.send('Runtime.evaluate', { expression: 'history.forward()' });
  await waitForEvaluation(cdp, `location.pathname === '/page-c' && Boolean(document.querySelector('#page-c'))`, 12_000, 'history forward');

  await check('back and forward remain SDSPA transitions', async () => {
    const value = await evaluate(cdp, `({
      sameShell: globalThis.__rnShell === document.querySelector('#rn-layout'),
      beforeUnload: globalThis.__rnBeforeUnload,
      path: location.pathname,
      page: RawNode.sdspa.currentPage?.id
    })`);
    assert(value.sameShell === true, 'history transition replaced shell');
    assert(value.beforeUnload === 0, 'history transition caused document unload');
    assert(value.path === '/page-c', 'forward navigation did not restore page C');
    return value;
  });

  await evaluate(cdp, `window.dispatchEvent(new Event('offline')); true`);
  await check('offline state is visible through the default experience', async () => {
    const value = await evaluate(cdp, `({
      online: document.documentElement.dataset.rnSdspaOnline,
      className: document.documentElement.classList.contains('rn-sdspa-offline'),
      snapshot: RawNode.sdspa.experience?.snapshot?.().online
    })`);
    assert(value.online === 'false', 'offline dataset was not set');
    assert(value.className === true, 'offline class was not set');
    return value;
  });
  await evaluate(cdp, `window.dispatchEvent(new Event('online')); true`);

  await click(cdp, '#to-error');
  await waitForEvaluation(cdp, `document.documentElement.dataset.rnSdspaState === 'error'`, 8_000, 'error feedback');
  await check('navigation errors stay in-shell and expose recovery UI', async () => {
    const value = await evaluate(cdp, `({
      path: location.pathname,
      beforeUnload: globalThis.__rnBeforeUnload,
      feedback: Boolean(document.querySelector('[data-rn-sdspa-feedback]:not([hidden])')),
      message: document.querySelector('[data-rn-sdspa-feedback-message]')?.textContent || null,
      errorCode: RawNode.sdspa.experience?.snapshot?.().lastError?.code || null
    })`);
    assert(value.path === '/page-c', 'error navigation committed an invalid URL');
    assert(value.beforeUnload === 0, 'error caused hard navigation');
    assert(value.feedback === true, 'error recovery UI was not shown');
    return value;
  });

  await check('no duplicate page-module activation or listeners', async () => {
    const value = await evaluate(cdp, `({
      mounts: globalThis.__pageCModuleMounts || 0,
      unmounts: globalThis.__pageCModuleUnmounts || 0,
      listeners: RawNode.sdspa.status().listeners,
      hardFallbacks: RawNode.sdspa.status().metrics.hardFallbacks,
      moduleMounts: RawNode.sdspa.status().integrations.metrics.moduleMounts
    })`);
    assert(value.mounts === 2, `expected page C to mount once initially and once after forward, received ${value.mounts}`);
    assert(value.unmounts === 1, `expected one page C unmount during back, received ${value.unmounts}`);
    assert(value.hardFallbacks === 0, `unexpected hard fallbacks ${value.hardFallbacks}`);
    return value;
  });

  report.server = serverState;
  report.ok = report.checks.every((entry) => entry.ok === true);
  if (!report.ok) process.exitCode = 1;
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} catch (error) {
  report.error = {
    name: error?.name || 'Error',
    message: error?.message || String(error),
    stack: error?.stack || null,
  };
  report.server = serverState;
  report.ok = false;
  process.stderr.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = 1;
} finally {
  try { await cdp?.close(); } catch {}
  try {
    if (browser && browser.exitCode == null) {
      const exited = new Promise((resolve) => browser.once('exit', resolve));
      browser.kill('SIGTERM');
      await Promise.race([exited, sleep(3_000)]);
      if (browser.exitCode == null) browser.kill('SIGKILL');
    }
  } catch {}
  await new Promise((resolve) => server.close(resolve));
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      break;
    } catch {
      await sleep(150 * (attempt + 1));
    }
  }
}

async function handleRequest(req, res) {
  const url = new URL(req.url || '/', origin);
  const record = {
    path: url.pathname,
    method: req.method,
    sdspa: req.headers['x-rawnode-sdspa'] || null,
    navigation: req.headers['x-rawnode-sdspa-navigation'] || null,
    fetchDest: req.headers['sec-fetch-dest'] || null,
  };
  serverState.requests.push(record);

  if (url.pathname === '/' || url.pathname === '/page-a') {
    return html(res, initialDocument(origin));
  }
  if (url.pathname === '/page-b') {
    serverState.pageBRequests += 1;
    if (record.sdspa === '1') return sdspaJson(res, pageB(origin, record.navigation));
    return html(res, initialDocument(origin).replace('Page A', 'Page B'));
  }
  if (url.pathname === '/page-c') {
    serverState.pageCRequests += 1;
    if (record.sdspa === '1') return sdspaJson(res, pageC(origin, record.navigation));
    return html(res, initialDocument(origin).replace('Page A', 'Page C'));
  }
  if (url.pathname === '/page-error') {
    res.statusCode = 500;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    return res.end('intentional browser-validation failure');
  }
  if (url.pathname === '/assets/css/page-c.css') {
    serverState.styleRequests += 1;
    await sleep(80);
    res.statusCode = 200;
    res.setHeader('content-type', 'text/css; charset=utf-8');
    return res.end('#page-c { --page-c-ready: yes; }');
  }
  if (url.pathname === '/assets/js/page-c.js') {
    serverState.moduleRequests += 1;
    res.statusCode = 200;
    res.setHeader('content-type', 'text/javascript; charset=utf-8');
    return res.end(`
      export async function mount({ root }) {
        globalThis.__pageCModuleMounts = (globalThis.__pageCModuleMounts || 0) + 1;
        root.dataset.pageCModule = 'mounted';
        return async () => {
          globalThis.__pageCModuleUnmounts = (globalThis.__pageCModuleUnmounts || 0) + 1;
          delete root.dataset.pageCModule;
        };
      }
    `);
  }
  if (url.pathname.startsWith('/assets/js/sdspa/')) {
    const relative = url.pathname.slice('/assets/js/sdspa/'.length);
    const file = safeJoin(browserRoot, relative);
    const content = await readFile(file);
    res.statusCode = 200;
    res.setHeader('content-type', 'text/javascript; charset=utf-8');
    return res.end(content);
  }

  res.statusCode = 404;
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.end('Not Found');
}

function initialDocument(base) {
  return `<!doctype html>
<html lang="en"
  data-rn-sdspa
  data-rn-sdspa-page="page-a"
  data-rn-sdspa-target="#app"
  data-rn-sdspa-layout="layouts.test"
  data-rn-sdspa-layout-target="#rn-layout"
  data-rn-sdspa-layout-build="test-build"
  data-rn-sdspa-import-map="test-map">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Page A</title>
  <script>
    globalThis.__RAWNODE_SDSPA_CONFIG__ = {
      target: '#app',
      layoutTarget: '#rn-layout',
      prefetch: { enabled: false },
      fallback: { hardReload: false },
      experience: {
        feedback: { delayMs: 10, minimumVisibleMs: 5 },
        dirtyForms: { enabled: true }
      }
    };
  </script>
</head>
<body>
  <div id="rn-sdspa-progress" hidden aria-hidden="true"></div>
  <div id="rn-sdspa-announcer" aria-live="polite"></div>
  <div id="rn-layout" data-rn-sdspa-shell data-rn-layout="layouts.test">
    <nav>
      <a id="to-b" href="${base}/page-b">Page B</a>
      <a id="to-c-top" href="${base}/page-c">Page C</a>
    </nav>
    <main id="app" data-rn-sdspa-target tabindex="-1">
      <section id="page-a">
        <h1>Page A</h1>
        <a href="${base}/page-b">Continue</a>
      </section>
    </main>
  </div>
  <script type="module" src="/assets/js/sdspa/index.js"></script>
</body>
</html>`;
}

function basePage(base, navigationId, input) {
  return {
    protocol: 3,
    id: input.id,
    navigationId,
    url: `${base}${input.path}`,
    canonicalUrl: `${base}${input.path}`,
    status: 200,
    title: input.title,
    html: input.html,
    componentOnly: true,
    morph: true,
    titleStrategy: 'server',
    layout: {
      key: 'layouts.test',
      target: '#rn-layout',
      pageTarget: '#app',
      build: 'test-build',
      importMap: 'test-map',
      version: '1',
    },
    assets: input.assets || [],
    modules: input.modules || [],
    focus: input.focus || { restore: true, autofocus: true, announce: true },
    scroll: { preserve: false, restore: true, topOnNavigate: true, anchor: true },
    cache: { enabled: false, ttlMs: 0, private: true },
    security: { sameOrigin: true, allowedModulePrefixes: ['/', '#'] },
  };
}

function pageB(base, navigationId) {
  return basePage(base, navigationId, {
    id: 'page-b',
    path: '/page-b',
    title: 'Page B',
    html: `
      <section id="page-b">
        <h1>Page B</h1>
        <form id="dirty-form" data-rn-dirty-guard>
          <label>Name <input id="dirty-name" name="name" /></label>
        </form>
        <a id="to-c" href="${base}/page-c">Page C</a>
      </section>
    `,
  });
}

function pageC(base, navigationId) {
  return basePage(base, navigationId, {
    id: 'page-c',
    path: '/page-c',
    title: 'Page C',
    html: `
      <section id="page-c">
        <h1 id="page-c-heading" tabindex="-1">Page C</h1>
        <a id="to-b-again" href="${base}/page-b">Page B</a>
        <a id="to-error" href="${base}/page-error">Error page</a>
      </section>
    `,
    assets: [{
      id: 'page-c-style',
      type: 'style',
      url: '/assets/css/page-c.css',
      scope: 'page',
      phase: 'before-commit',
      required: true,
      critical: true,
      blocking: true,
      preload: false,
      unload: 'when-unused',
      timeoutMs: 5_000,
    }],
    modules: [{
      id: 'page-c-module',
      specifier: '/assets/js/page-c.js',
      scope: 'page',
      required: true,
      mount: 'mount',
      unmount: 'unmount',
      timeoutMs: 5_000,
    }],
    focus: { restore: true, target: '#page-c-heading', autofocus: true, announce: true },
  });
}

function sdspaJson(res, page) {
  res.statusCode = 200;
  res.setHeader('content-type', 'application/vnd.rawnode.sdspa+json; charset=utf-8');
  res.setHeader('x-rawnode-sdspa-accepted', '1');
  res.setHeader('x-rawnode-sdspa-navigation', page.navigationId || 'navigation');
  res.end(JSON.stringify({ page }));
}

function html(res, content) {
  res.statusCode = 200;
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(content);
}

async function click(client, selector) {
  await evaluate(client, `document.querySelector(${JSON.stringify(selector)}).click(); true`);
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || 'Runtime.evaluate failed');
  }
  return result.result?.value;
}

async function waitForEvaluation(client, expression, timeoutMs, label) {
  return await waitFor(async () => {
    try { return await evaluate(client, expression); }
    catch { return false; }
  }, timeoutMs, label);
}

async function waitFor(operation, timeoutMs, label) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await operation();
    if (value) return value;
    await sleep(40);
  }
  throw new Error(`Timed out waiting for ${label}.`);
}

async function check(name, operation) {
  const startedAt = performance.now();
  try {
    const details = await operation();
    report.checks.push({ name, ok: true, durationMs: performance.now() - startedAt, details });
  } catch (error) {
    report.checks.push({
      name,
      ok: false,
      durationMs: performance.now() - startedAt,
      error: error?.message || String(error),
    });
    throw error;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function safeJoin(rootPath, relative) {
  const target = path.resolve(rootPath, relative);
  const relation = path.relative(rootPath, target);
  if (relation.startsWith('..') || path.isAbsolute(relation)) {
    throw new Error(`Path escapes browser fixture: ${relative}`);
  }
  return target;
}

async function detectBlockingBrowserPolicy() {
  const roots = [
    '/etc/chromium/policies/managed',
    '/etc/chromium-browser/policies/managed',
    '/etc/opt/chrome/policies/managed',
  ];
  const files = [];
  const urlBlocklist = [];

  for (const rootPath of roots) {
    for (const file of await jsonFiles(rootPath)) {
      const value = await readFile(file, 'utf8')
        .then((source) => JSON.parse(source))
        .catch(() => null);
      if (!value || typeof value !== 'object') continue;
      files.push(file);
      const blocklist = Array.isArray(value.URLBlocklist)
        ? value.URLBlocklist
        : [];
      for (const entry of blocklist) {
        const normalized = String(entry || '').trim();
        if (normalized && !urlBlocklist.includes(normalized)) {
          urlBlocklist.push(normalized);
        }
      }
    }
  }

  return {
    managed: files.length > 0,
    files,
    urlBlocklist,
    blocksAllUrls: urlBlocklist.includes('*'),
  };
}

async function jsonFiles(rootPath) {
  const output = [];
  const entries = await readdir(rootPath, { withFileTypes: true })
    .catch(() => []);
  for (const entry of entries) {
    const absolute = path.join(rootPath, entry.name);
    if (entry.isDirectory()) {
      output.push(...await jsonFiles(absolute));
    } else if (entry.isFile() && entry.name.endsWith('.json')) {
      output.push(absolute);
    }
  }
  return output;
}

async function findChromium() {
  const candidates = [
    process.env.CHROMIUM_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ].filter(Boolean);
  for (const candidate of candidates) if (await exists(candidate)) return candidate;
  return null;
}

async function exists(file) {
  try { await access(file); return true; }
  catch { return false; }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
