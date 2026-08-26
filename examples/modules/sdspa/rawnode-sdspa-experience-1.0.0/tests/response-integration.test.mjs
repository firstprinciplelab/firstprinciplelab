'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

async function loadResponse() {
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-response-sdspa-'));
  await mkdir(path.join(root, 'sdspa'), { recursive: true });
  await copyFile(
    new URL('../payload/src/routes/http/Response.js', import.meta.url),
    path.join(root, 'Response.js'),
  );
  await writeFile(path.join(root, 'Request.js'), `
    export class Request { static release() {} }
  `);
  await writeFile(path.join(root, 'sdspa', 'SdspaProtocol.js'), `
    export function detectSdspaRequest(req) {
      return { enabled: req?.headers?.['x-rawnode-sdspa'] === '1' };
    }
    export function appendSdspaVary() {}
    export function setSdspaHeaders(res, meta = {}) {
      res.header('X-RawNode-SDSPA', '1');
      res.locals.__testSdspaMeta = meta;
    }
    export function toSdspaPayload(html) { return String(html); }
  `);
  const imported = await import(`${pathToFileURL(path.join(root, 'Response.js')).href}?v=${Date.now()}`);
  return { Response: imported.Response, root };
}

function rawResponse() {
  const headers = new Map();
  return {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    writableFinished: false,
    destroyed: false,
    closed: false,
    body: '',
    setHeader(name, value) { headers.set(String(name).toLowerCase(), value); },
    getHeader(name) { return headers.get(String(name).toLowerCase()); },
    removeHeader(name) { headers.delete(String(name).toLowerCase()); },
    end(value = '') {
      this.body += value == null ? '' : String(value);
      this.headersSent = true;
      this.writableEnded = true;
      this.writableFinished = true;
    },
    write(value = '') { this.body += String(value); return true; },
    on() {},
  };
}

function runtime() {
  const renderCalls = [];
  const transforms = [];
  const manager = {
    experience: {
      async prepareView({ data, options, view }) {
        const effective = {
          ...options,
          sdspa: true,
          application: 'portal',
          shell: 'portal',
          layout: 'layouts.app',
          target: '#app',
          layoutTarget: '#rn-layout',
          layoutVersion: '1',
          layoutKey: 'portal:v1',
          buildId: 'build-1',
          title: options.title || 'About',
          pageId: 'portal.about',
        };
        return {
          options: effective,
          data: {
            shellTitle: 'Injected before render',
            currentPath: '/about',
            ...data,
            title: effective.title,
            __rnSdspaOptions: effective,
          },
          context: { currentPath: '/about' },
          effective: { options: effective },
        };
      },
    },
    async transformRenderedDocument(html, context) {
      transforms.push(context);
      return html;
    },
  };
  const view = {
    async render(name, data, options) {
      renderCalls.push({ name, data, options });
      if (name === 'layouts.app') {
        return `<!doctype html><html><head><title>${data.title}</title></head><body><div id="rn-layout"><strong>${data.shellTitle}</strong><main id="app">${data.slot}</main></div></body></html>`;
      }
      return `<section data-view="${name}">${data.title}:${data.shellTitle}:${data.explicit}</section>`;
    },
    async renderDocs(name, data, options) {
      renderCalls.push({ name, data, options, docs: true });
      return `<!doctype html><html><body><div id="rn-layout"><main id="app">${data.title}:${data.shellTitle}</main></div></body></html>`;
    },
  };
  const app = {
    resolve(key) {
      if (key === 'view') return view;
      if (key === 'sdspa.manager' || key === 'sdspa') return manager;
      return null;
    },
  };
  return { app, manager, view, renderCalls, transforms };
}

test('Response.render compiles shell and page data before View rendering and wraps a convention-only fragment', async () => {
  const { Response, root } = await loadResponse();
  try {
    const state = runtime();
    const raw = rawResponse();
    const req = {
      url: '/about',
      method: 'GET',
      headers: { host: 'localhost:3000' },
      route: { path: '/about', name: 'portal.about', meta: { sdspa: true } },
      user: null,
      session: null,
    };
    const res = new Response(raw, state.app, req);
    await res.render('pages.about', { explicit: 'yes' }, { title: 'About' });

    assert.equal(state.renderCalls.length, 2);
    assert.equal(state.renderCalls[0].name, 'pages.about');
    assert.equal(state.renderCalls[0].data.shellTitle, 'Injected before render');
    assert.equal(state.renderCalls[0].data.currentPath, '/about');
    assert.equal(state.renderCalls[1].name, 'layouts.app');
    assert.match(state.renderCalls[1].data.slot, /pages\.about/);
    assert.match(raw.body, /<!doctype html>/i);
    assert.match(raw.body, /Injected before render/);
    assert.equal(state.transforms.length, 1);
    assert.equal(state.transforms[0].options.layout, 'layouts.app');
    assert.equal(state.transforms[0].options.pageId, 'portal.about');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Response.docs applies the same effective descriptor before Markdown documentation rendering', async () => {
  const { Response, root } = await loadResponse();
  try {
    const state = runtime();
    const raw = rawResponse();
    const req = {
      url: '/docs/about',
      method: 'GET',
      headers: { host: 'localhost:3000' },
      route: { path: '/docs/about', name: 'docs.about', meta: { sdspa: true } },
      user: null,
      session: null,
    };
    const res = new Response(raw, state.app, req);
    await res.docs('docs.about', {}, { title: 'About Docs' });

    assert.equal(state.renderCalls.length, 1);
    assert.equal(state.renderCalls[0].docs, true);
    assert.equal(state.renderCalls[0].data.shellTitle, 'Injected before render');
    assert.equal(state.renderCalls[0].options.layout, 'layouts.app');
    assert.equal(state.transforms.length, 1);
    assert.equal(state.transforms[0].data.shellTitle, 'Injected before render');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
