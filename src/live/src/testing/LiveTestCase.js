'use strict';

// src/live/src/testing/LiveTestCase.js

import { randomUUID } from 'node:crypto';
import { FakeLiveConnection } from './FakeLiveConnection.js';
import { assert, deepSubset, htmlContains, hasEvent } from './assertions.js';

function decodeHtmlAttr(value) {
  return String(value || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function extractLiveAttrs(html) {
  const input = String(html || '');
  const get = (name) => {
    const re = new RegExp(`${name}="([^"]*)"`, 'i');
    const m = input.match(re);
    return m ? decodeHtmlAttr(m[1]) : null;
  };
  const data = get('raw-data');
  const snapshot = get('raw-snapshot');
  return {
    data: data ? JSON.parse(data) : null,
    checksum: get('raw-checksum'),
    snapshot: snapshot ? JSON.parse(snapshot) : null,
    signature: get('raw-signature'),
    cid: get('data-rn-cid'),
  };
}

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}

export class LiveTestCase {
  constructor({ app, runtime, name, props = {}, cid = null } = {}) {
    this.app = app || null;
    this.runtime = runtime || safeResolve(app, 'live') || safeResolve(app, 'live.runtime');
    if (!this.runtime) throw new Error('LiveTestCase requires a Live runtime.');
    this.name = name;
    this.props = props;
    this.cid = cid || `test-${randomUUID?.() || Date.now()}`;
    this.connection = new FakeLiveConnection({ id: `${this.cid}:connection` });
    this.html = '';
    this.attrs = null;
    this.response = null;
  }

  static async mount(app, nameOrClass, props = {}, options = {}) {
    const runtime = options.runtime || safeResolve(app, 'live') || safeResolve(app, 'live.runtime');
    if (!runtime) throw new Error('Live runtime is not resolvable.');

    let name = options.name || null;
    if (typeof nameOrClass === 'function') {
      name = name || nameOrClass.key || nameOrClass.name || `test-${Date.now()}`;
      runtime.register(name, nameOrClass);
    } else {
      name = String(nameOrClass || '').trim();
    }

    if (!name) throw new Error('LiveTestCase.mount() requires a component name or class.');

    const test = new LiveTestCase({ app, runtime, name, props, cid: options.cid });
    await test.render(props);
    return test;
  }

  async render(props = this.props) {
    this.props = props || {};
    this.html = await this.runtime.renderComponent(this.name, this.props, { cid: this.cid });
    this.attrs = extractLiveAttrs(this.html);
    return this;
  }

  async call(action, params = [], options = {}) {
    assert(this.attrs, 'Component must be rendered before calling an action.');
    const actionParams = Array.isArray(params) ? params : [params];
    await this.runtime.handleLiveAction(this.connection, {
      name: this.name,
      cid: this.cid,
      action,
      actionId: options.actionId || randomUUID?.() || `${Date.now()}-${Math.random()}`,
      params: actionParams,
      renderId: options.renderId || `test-render-${Date.now()}`,
      data: this.attrs.data,
      checksum: this.attrs.checksum,
      snapshot: this.attrs.snapshot,
      signature: this.attrs.signature,
      sync: options.sync,
      room: options.room,
    });

    this.response = this.connection.last('live_response')?.[1] || null;
    if (this.response?.html) {
      this.html = this.response.html;
      this.attrs = extractLiveAttrs(this.html);
    }
    return this;
  }

  state() {
    return this.response?.data || this.attrs?.data || null;
  }

  assertState(expected) {
    deepSubset(this.state(), expected);
    return this;
  }

  assertHtmlContains(needle) {
    htmlContains(this.html, needle);
    return this;
  }

  assertEvent(event) {
    hasEvent(this.connection, event);
    return this;
  }

  assertOk() {
    assert(this.response, 'Expected a live_response from the runtime.');
    return this;
  }
}

export default LiveTestCase;
