

'use strict';

// src/submodules/lib/faker-server/index.js

const http = require('node:http');
const { PassThrough } = require('node:stream');
const { URL } = require('node:url');

// Save original http.request
const _origRequest = http.request;

const { lowerCaseKeys } = require('./core');

/**
 * Fake HTTP server to intercept requests with advanced matching
 */
class FakeServer {
  constructor() {
    this.rules = [];
    this.fallbackCallback = null;
    this.enabled = false;
  }

  /**
   * Register a handler rule.
   * @param {string} method - HTTP method
   * @param {string|RegExp} path - request path or regex
   * @param {object|function} optsOrCallback
   *   function(req, res)
   *   object { callback, delayMs, error, headers, query, bodyMatch, once }
   */
  on(method, path, optsOrCallback) {
    const rule = Object.assign({
      method: method.toUpperCase(),
      path,
      callback: null,
      delayMs: 0,
      error: null,
      headers: null,
      query: null,
      bodyMatch: null,
      once: false
    }, typeof optsOrCallback === 'object' ? optsOrCallback : { callback: optsOrCallback });
    this.rules.push(rule);
    return this;
  }

  /** Fallback for unmatched requests */
  fallback(callback) {
    this.fallbackCallback = callback;
    return this;
  }

  /** Enable interception */
  enable() {
    if (this.enabled) return;
    http.request = (options, cb) => this._intercept(options, cb);
    this.enabled = true;
  }

  /** Disable and restore original http.request */
  disable() {
    if (!this.enabled) return;
    http.request = _origRequest;
    this.enabled = false;
  }

  _intercept(options, cb) {
    const method = (options.method || 'GET').toUpperCase();
    const host = options.hostname || options.host || 'localhost';
    const urlObj = new URL(options.path || options.pathname || '/', `http://${host}`);
    const fullPath = urlObj.pathname + urlObj.search;
    const reqHeaders = lowerCaseKeys(options.headers || {});

    // find matching rule
    let matchedIndex = this.rules.findIndex(r => {
      if (r.method !== method) return false;
      // path match
      if (r.path instanceof RegExp) {
        if (!r.path.test(fullPath)) return false;
      } else if (r.path !== urlObj.pathname) return false;
      // headers match (support regex)
      if (r.headers) {
        for (const [k, v] of Object.entries(r.headers)) {
          const actual = reqHeaders[k.toLowerCase()];
          if (v instanceof RegExp) { if (!v.test(actual || '')) return false; }
          else if (actual !== v) return false;
        }
      }
      // query match
      if (r.query) {
        for (const [k, v] of Object.entries(r.query)) {
          const val = urlObj.searchParams.get(k);
          if (v instanceof RegExp) { if (!v.test(val || '')) return false; }
          else if (val !== v) return false;
        }
      }
      return true;
    });

    // no rule matched
    if (matchedIndex < 0) {
      if (this.fallbackCallback) {
        return this._simulate(options, cb, this.fallbackCallback);
      }
      return _origRequest(options, cb);
    }

    // remove if once
    const rule = this.rules[matchedIndex];
    if (rule.once) this.rules.splice(matchedIndex, 1);

    return this._simulate(options, cb, rule.callback, rule);
  }

  _simulate(options, cb, callback, rule = {}) {
    const { delayMs = 0, error = null, bodyMatch = null } = rule;
    const host = options.hostname || options.host || 'localhost';
    const urlObj = new URL(options.path || options.pathname || '/', `http://${host}`);
    const reqStream = new PassThrough();
    const resStream = new PassThrough();
    resStream.statusCode = 200;
    resStream.headers = {};
    process.nextTick(() => cb(resStream));

    // collect body data
    let reqBody = '';
    reqStream.on('data', chunk => reqBody += chunk);
    reqStream.on('end', () => {
      // body match
      if (bodyMatch) {
        const bm = bodyMatch;
        let ok;
        if (bm instanceof RegExp) ok = bm.test(reqBody);
        else if (typeof bm === 'function') ok = bm(reqBody);
        else ok = reqBody === bm;
        if (!ok) return _origRequest(options, cb);
      }
      const invoke = () => {
        if (error) {
          const err = error instanceof Error ? error : new Error(error);
          reqStream.emit('error', err);
          return;
        }
        const fakeReq = {
          method: rule.method || options.method,
          path: urlObj.pathname,
          headers: rule.headers || options.headers,
          query: Object.fromEntries(urlObj.searchParams),
          body: reqBody
        };
        const fakeRes = {
          writeHead: (status, hdrs) => { resStream.statusCode = status; resStream.headers = hdrs; },
          write: chunk => resStream.write(chunk),
          end: chunk => { if (chunk) resStream.write(chunk); resStream.end(); }
        };
        callback(fakeReq, fakeRes);
      };
      if (delayMs) setTimeout(invoke, delayMs);
      else invoke();
    });

    return reqStream;
  }
}

module.exports = FakeServer;
