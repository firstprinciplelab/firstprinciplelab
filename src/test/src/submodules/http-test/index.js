// File: src/http-test.js
'use strict';

const http = require('node:http');
const { URL } = require('node:url');
const assert = require('node:assert');
const { PassThrough } = require('node:stream');

/**
 * Start a test HTTP server on a random port.
 */
async function createTestServer(handler) {
  const server = http.createServer(handler);
  await new Promise(res => server.listen(0, '127.0.0.1', res));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}`;
  return {
    server,
    url,
    close: () => new Promise(res => server.close(res))
  };
}

/**
 * Low‑level request wrapper.
 */
function makeRequest(method, baseUrl, path, options = {}) {
  const urlObj = new URL(path, baseUrl);
  const req = http.request({
    method,
    hostname: urlObj.hostname,
    port: urlObj.port,
    path: urlObj.pathname + urlObj.search,
    headers: options.headers
  });
  let body = '';
  return new Promise((resolve, reject) => {
    req.on('response', res => {
      res.on('data', chunk => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body, url: urlObj }));
    });
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

/**
 * Chainable request for fluent assertions.
 */
class ChainableRequest {
  constructor(promise) {
    this.promise = promise;
  }

  timeout(ms) {
    const timed = new Promise((_, rej) =>
      setTimeout(() => rej(new Error(`Timed out after ${ms}ms`)), ms)
    );
    this.promise = Promise.race([this.promise, timed]);
    return this;
  }

  expectStatus(code) {
    this.promise = this.promise.then(res => {
      assert.strictEqual(res.status, code, `Expected ${code}, got ${res.status}`);
      return res;
    });
    return this;
  }

  expectHeader(key, expected) {
    this.promise = this.promise.then(res => {
      const actual = res.headers[key.toLowerCase()];
      assert.strictEqual(actual, expected, `Header ${key}: expected '${expected}', got '${actual}'`);
      return res;
    });
    return this;
  }

  expectBodyMatches(regex) {
    this.promise = this.promise.then(res => {
      assert.ok(regex.test(res.body), `Body did not match ${regex}, got '${res.body}'`);
      return res;
    });
    return this;
  }

  // ... other expectXxx methods ...

  then(fn) {
    return this.promise.then(fn);
  }
  catch(fn) {
    return this.promise.catch(fn);
  }
}

/**
 * Convenience wrapper: spin up server and return chainable clients.
 */
async function testHttp(handler) {
  const { server, url, close } = await createTestServer(handler);
  const wrap = method => path => new ChainableRequest(makeRequest(method, url, path));
  return {
    get: wrap('GET'),
    post: wrap('POST'),
    put: wrap('PUT'),
    delete: wrap('DELETE'),
    close
  };
}

module.exports = { createTestServer, makeRequest, ChainableRequest, testHttp };
