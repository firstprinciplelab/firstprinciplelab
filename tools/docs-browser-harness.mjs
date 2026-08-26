#!/usr/bin/env node
'use strict';

import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';

const options = parseArgs(process.argv.slice(2));
const baseUrl = String(options.url || process.env.DOCS_TEST_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const required = bool(options.require, false);
const screenshotsDirectory = options['screenshots-dir'] ? path.resolve(String(options['screenshots-dir'])) : null;
const entryPath = normalizePath(options.entry || '/docs/1.x');
const chrome = options.chrome || findChrome();

if (!chrome) {
  const report = { ok: !required, executed: false, skipped: true, reason: 'Chromium-compatible browser was not found.', baseUrl };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = required ? 1 : 0;
} else {
  const port = await freePort();
  const profile = await mkdtemp(path.join(tmpdir(), 'rawnode-docs-cdp-'));
  const child = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--metrics-recording-only', '--mute-audio', '--hide-scrollbars', '--remote-debugging-address=127.0.0.1', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  try {
    const endpoint = await waitForEndpoint(port, 10_000);
    const client = await CdpClient.connect(endpoint.webSocketDebuggerUrl);
    const events = { documents: 0, requests: [], console: [], exceptions: [], lifecycle: [], sockets: [] };
    client.on('Page.frameNavigated', (event) => { if (!event.frame.parentId) events.documents++; });
    client.on('Network.requestWillBeSent', (event) => events.requests.push({ url: event.request.url, type: event.type }));
    client.on('Runtime.consoleAPICalled', (event) => events.console.push({ type: event.type, text: event.args.map((arg) => arg.value ?? arg.description ?? '').join(' ') }));
    client.on('Runtime.exceptionThrown', (event) => events.exceptions.push(event.exceptionDetails?.text || 'exception'));
    client.on('Page.lifecycleEvent', (event) => events.lifecycle.push(event.name));
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Network.enable');
    await client.send('Page.setLifecycleEventsEnabled', { enabled: true });
    await client.send('Performance.enable');
    await client.send('DOM.enable');
    if (screenshotsDirectory) await mkdir(screenshotsDirectory, { recursive: true });

    const matrix = [
      entryPath,
      '/docs/1.x/live',
      '/docs/1.x/live/components',
      '/docs/1.x/live/forms',
      '/docs/1.x/rawmongo',
      '/docs/1.x/live/interactive-example',
    ];
    const pages = [];
    for (let index = 0; index < matrix.length; index++) {
      const pathName = matrix[index];
      if (index === 0) {
        await client.send('Page.navigate', { url: `${baseUrl}${pathName}` });
      } else {
        await evaluate(client, `globalThis.RawNode?.sdspa?.navigate ? RawNode.sdspa.navigate(${JSON.stringify(pathName)}, { source: 'cdp-harness' }) : location.assign(${JSON.stringify(pathName)})`);
      }
      await waitForPage(client, pathName, 15_000);
      const snapshot = await evaluate(client, `(() => ({
        href: location.href,
        title: document.title,
        h1: document.querySelector('#app h1')?.textContent?.trim() || '',
        target: Boolean(document.querySelector('#app[data-rn-sdspa-target]')),
        layout: Boolean(document.querySelector('#rn-docs-layout[data-rn-sdspa-shell]')),
        styleReady: Array.from(document.styleSheets).every((sheet) => { try { return Boolean(sheet.href || sheet.cssRules); } catch { return Boolean(sheet.href); } }),
        moduleMounts: RawNode?.docs?.diagnostics?.()?.counters?.['page:mounted'] || 0,
        moduleUnmounts: RawNode?.docs?.diagnostics?.()?.counters?.['page:unmounted'] || 0,
        liveConnections: RawNode?.Live?.diagnostics?.()?.transport?.pool?.owners ?? RawNode?.liveStats?.()?.connections ?? null,
        shellScripts: document.querySelectorAll('script[data-rn-core]').length,
        focused: document.activeElement?.id || document.activeElement?.tagName || null,
      }))()`);
      snapshot.performance = metricsMap(await client.send('Performance.getMetrics'));
      snapshot.listeners = {
        document: await eventListenerCount(client, 'document'),
        window: await eventListenerCount(client, 'globalThis'),
      };
      if (screenshotsDirectory) {
        const capture = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, fromSurface: true });
        const file = path.join(screenshotsDirectory, `${String(index + 1).padStart(2, '0')}-${slug(pathName)}.png`);
        await writeFile(file, Buffer.from(capture.data, 'base64'));
        snapshot.screenshot = file;
      }
      pages.push(snapshot);
    }

    const historyCheck = { back: false, forward: false };
    if (matrix.length > 1) {
      const previousPath = matrix[matrix.length - 2];
      await evaluate(client, 'history.back()');
      await waitForPage(client, previousPath, 15_000);
      historyCheck.back = true;
      await evaluate(client, 'history.forward()');
      await waitForPage(client, matrix[matrix.length - 1], 15_000);
      historyCheck.forward = true;
    }

    const result = {
      ok: pages.every((page) => page.layout && page.target && page.h1 && page.styleReady) && events.exceptions.length === 0 && historyCheck.back && historyCheck.forward,
      executed: true,
      browser: chrome,
      baseUrl,
      documentNavigations: events.documents,
      pages,
      resourceRequests: events.requests.length,
      console: events.console,
      exceptions: events.exceptions,
      lifecycle: Array.from(new Set(events.lifecycle)),
      history: historyCheck,
      screenshotsDirectory,
      assertions: {
        oneInitialDocumentNavigation: events.documents === 1,
        allPagesRendered: pages.every((page) => page.h1),
        selectorsStable: pages.every((page) => page.layout && page.target),
        stylesReady: pages.every((page) => page.styleReady),
        noExceptions: events.exceptions.length === 0,
        shellScriptCountStable: new Set(pages.map((page) => page.shellScripts)).size === 1,
        backNavigationRestored: historyCheck.back,
        forwardNavigationRestored: historyCheck.forward,
        listenerDiagnosticsRecorded: pages.every((page) => Number.isInteger(page.listeners?.document) && Number.isInteger(page.listeners?.window)),
        memoryMetricsRecorded: pages.every((page) => Number.isFinite(page.performance?.JSHeapUsedSize)),
        screenshotsRecorded: screenshotsDirectory ? pages.every((page) => Boolean(page.screenshot)) : null,
      },
      manualRequired: ['Firefox', 'Safari', 'mobile Safari', 'mobile Chrome', 'screen reader'],
    };
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (!result.ok) process.exitCode = 1;
    await client.close();
  } catch (error) {
    process.stderr.write(`${JSON.stringify({ ok: false, executed: true, error: { message: error?.message || String(error), stack: error?.stack }, chromeStderr: stderr.slice(-4000) }, null, 2)}\n`);
    process.exitCode = 1;
  } finally {
    child.kill('SIGTERM');
    await rm(profile, { recursive: true, force: true });
  }
}

class CdpClient {
  constructor(socket) { this.socket = socket; this.sequence = 0; this.pending = new Map(); this.listeners = new Map(); socket.addEventListener('message', (event) => this.message(event.data)); socket.addEventListener('close', () => this.rejectAll(new Error('CDP connection closed.'))); }
  static async connect(url) { const socket = new WebSocket(url); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); }); return new CdpClient(socket); }
  on(method, listener) { if (!this.listeners.has(method)) this.listeners.set(method, new Set()); this.listeners.get(method).add(listener); }
  send(method, params = {}) { const id = ++this.sequence; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.socket.send(JSON.stringify({ id, method, params })); }); }
  message(raw) { let value; try { value = JSON.parse(String(raw)); } catch { return; } if (value.id) { const pending = this.pending.get(value.id); if (!pending) return; this.pending.delete(value.id); if (value.error) pending.reject(Object.assign(new Error(value.error.message), { details: value.error })); else pending.resolve(value.result); return; } for (const listener of this.listeners.get(value.method) || []) try { listener(value.params || {}); } catch {} }
  rejectAll(error) { for (const pending of this.pending.values()) pending.reject(error); this.pending.clear(); }
  async close() { try { this.socket.close(); } catch {} }
}

async function evaluate(client, expression) { const result = await client.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'Evaluation failed.'); return result.result?.value; }
async function waitForPage(client, pathname, timeoutMs) { const started = Date.now(); while (Date.now() - started < timeoutMs) { const value = await evaluate(client, `({ path: location.pathname, ready: Boolean(document.querySelector('#app h1')) })`); if (value.path === pathname && value.ready) { await new Promise((resolve) => setTimeout(resolve, 150)); return; } await new Promise((resolve) => setTimeout(resolve, 100)); } throw new Error(`Timed out waiting for ${pathname}`); }
async function waitForEndpoint(port, timeoutMs) { const started = Date.now(); while (Date.now() - started < timeoutMs) { try { const response = await fetch(`http://127.0.0.1:${port}/json/list`); const list = await response.json(); const page = list.find((entry) => entry.type === 'page'); if (page?.webSocketDebuggerUrl) return page; } catch {} await new Promise((resolve) => setTimeout(resolve, 100)); } throw new Error('Chromium DevTools endpoint did not become ready.'); }

async function eventListenerCount(client, expression) {
  const result = await client.send('Runtime.evaluate', { expression, returnByValue: false });
  const objectId = result.result?.objectId;
  if (!objectId) return 0;
  try {
    const listeners = await client.send('DOMDebugger.getEventListeners', { objectId, depth: 1, pierce: true });
    return Array.isArray(listeners.listeners) ? listeners.listeners.length : 0;
  } finally {
    await client.send('Runtime.releaseObject', { objectId }).catch(() => {});
  }
}
function metricsMap(result = {}) { return Object.fromEntries((result.metrics || []).map((entry) => [entry.name, entry.value])); }
function slug(value) { return String(value || 'page').replace(/^\/+|\/+$/g, '').replace(/[^A-Za-z0-9_-]+/g, '-') || 'index'; }
function normalizePath(value) { const text = String(value || '/docs/1.x').trim(); return text.startsWith('/') ? text : `/${text}`; }

function findChrome() { for (const name of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']) { const result = spawnSync('which', [name], { encoding: 'utf8' }); if (result.status === 0 && result.stdout.trim()) return result.stdout.trim(); } return null; }
function freePort() { return new Promise((resolve, reject) => { const server = net.createServer(); server.unref(); server.once('error', reject); server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)); }); }); }
function parseArgs(argv) { const out = {}; for (let i = 0; i < argv.length; i++) { const token = String(argv[i]); if (!token.startsWith('--')) continue; const eq = token.indexOf('='); if (eq !== -1) out[token.slice(2, eq)] = token.slice(eq + 1); else { const key = token.slice(2); const next = argv[i + 1]; if (next !== undefined && !String(next).startsWith('--')) { out[key] = next; i++; } else out[key] = true; } } return out; }
function bool(value, fallback = false) { return value == null ? fallback : value === true || ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase()); }
