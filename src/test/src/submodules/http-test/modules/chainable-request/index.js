'use strict';

const http = require('node:http');
const { URL } = require('node:url');
const assert = require('node:assert');

/**

/**
 * Chainable request for assertions and timeouts
 */
class ChainableRequest {
    constructor(promise) {
      this.promise = promise;
    }
  
    /** Set a timeout in ms */
    timeout(ms) {
      const timed = new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`Request timed out after ${ms} ms`)), ms)
      );
      this.promise = Promise.race([this.promise, timed]);
      return this;
    }
  
    /** Expect a status code */
    expectStatus(code) {
      this.promise = this.promise.then(res => {
        assert.strictEqual(res.status, code, `Expected status ${code}, got ${res.status}`);
        return res;
      });
      return this;
    }
  
    /** Expect a header exact value */
    expectHeader(key, expected) {
      this.promise = this.promise.then(res => {
        const actual = res.headers[key.toLowerCase()];
        assert.strictEqual(actual, expected, `Expected header '${key}': '${expected}', got '${actual}'`);
        return res;
      });
      return this;
    }
  
    /** Expect header contains substring */
    expectHeaderContains(key, substring) {
      this.promise = this.promise.then(res => {
        const actual = res.headers[key.toLowerCase()];
        assert.ok(actual && actual.includes(substring), `Expected header '${key}' to contain '${substring}', got '${actual}'`);
        return res;
      });
      return this;
    }
  
    /** Expect body exact match */
    expectBody(expected) {
      this.promise = this.promise.then(res => {
        assert.strictEqual(res.body, expected, `Expected body '${expected}', got '${res.body}'`);
        return res;
      });
      return this;
    }
  
    /** Expect JSON body matching object (partial or full) */
    expectJSON(expected, partial = false) {
      this.promise = this.promise.then(res => {
        let json;
        try { json = JSON.parse(res.body); } catch {
          throw new Error('Response body is not valid JSON');
        }
        function isPartialMatch(exp, rec) {
          if (typeof exp !== 'object' || exp === null) {
            return exp === rec;
          }
          for (const k in exp) {
            if (!(k in rec)) return false;
            if (!isPartialMatch(exp[k], rec[k])) return false;
          }
          return true;
        }
        if (partial) {
          if (!isPartialMatch(expected, json)) {
            throw new Error(`Expected JSON to partially match ${JSON.stringify(expected)}, got ${res.body}`);
          }
        } else {
          assert.deepStrictEqual(json, expected, `Expected JSON ${JSON.stringify(expected)}, got ${res.body}`);
        }
        return res;
      });
      return this;
    }
  
    /** Expect JSON schema: simple type and structure checks */
    expectJSONSchema(schema) {
      this.promise = this.promise.then(res => {
        let json;
        try { json = JSON.parse(res.body); } catch {
          throw new Error('Response body is not valid JSON');
        }
        function validate(obj, schemaDef, path = '') {
          for (const key in schemaDef) {
            const expected = schemaDef[key];
            const actual = obj[key];
            const current = path ? `${path}.${key}` : key;
            if (expected === String) {
              if (typeof actual !== 'string') throw new Error(`Expected string at '${current}', got ${typeof actual}`);
            } else if (expected === Number) {
              if (typeof actual !== 'number') throw new Error(`Expected number at '${current}', got ${typeof actual}`);
            } else if (expected === Boolean) {
              if (typeof actual !== 'boolean') throw new Error(`Expected boolean at '${current}', got ${typeof actual}`);
            } else if (Array.isArray(expected)) {
              if (!Array.isArray(actual)) throw new Error(`Expected array at '${current}', got ${typeof actual}`);
              const itemDef = expected[0];
              actual.forEach((it, idx) => validate({item: it}, {item: itemDef}, `${current}[${idx}]`));
            } else if (expected && typeof expected === 'object') {
              if (typeof actual !== 'object' || actual === null) throw new Error(`Expected object at '${current}', got ${typeof actual}`);
              validate(actual, expected, current);
            } else {
              throw new Error(`Invalid schema definition at '${current}': ${expected}`);
            }
          }
        }
        validate(json, schema);
        return res;
      });
      return this;
    }
  
    /** Final then */
    then(fn) { return this.promise.then(fn); }
    /** Final catch */
    catch(fn) { return this.promise.catch(fn); }
  }

  /**
 * Convenience: spin up server and return chainable clients plus close
 */
async function testHttp(handler) {
    const { server, url, close } = await createTestServer(handler);
    const wrap = method => (path, options) => new ChainableRequest(
      makeRequest(method, url, path, options)
    );
    return {
      get: wrap('GET'),
      post: wrap('POST'),
      put: wrap('PUT'),
      delete: wrap('DELETE'),
      close
    };
  }

  /**
 * Create an ephemeral HTTP server for testing.
 * @param {function} handler - (req, res) => void
 * @returns {Promise<{ server: http.Server, url: string, close: function(): Promise }>
 */
function createTestServer(handler) {
    const server = http.createServer(handler);
    return new Promise(resolve => {
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        const url = `http://127.0.0.1:${port}`;
        resolve({ server, url, close: () => new Promise(r => server.close(r)) });
      });
    });
  }
  
  /**
   * Low-level HTTP request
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
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          resolve({ status: res.statusCode, headers: res.headers, body, url: urlObj });
        });
      });
      req.on('error', reject);
      if (options.body) req.write(options.body);
      req.end();
    });
  }

  /** Assert a header value */
function assertHeader(response, key, expected) {
  const actual = response.headers[key.toLowerCase()];
  assert.strictEqual(actual, expected, `Expected header '${key}': '${expected}', got '${actual}'`);
}

/** Assert response body exact match */
function assertBody(response, expected) {
  assert.strictEqual(response.body, expected, `Expected body '${expected}', got '${response.body}'`);
}

  

  module.exports = {
    createTestServer,
    makeRequest,
    testHttp,
    assertHeader,
    assertBody,
    ChainableRequest
  };
