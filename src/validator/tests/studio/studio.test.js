'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const api = require('../../index.cjs');

async function fixture(t) {
  const manager = new api.ValidatorManager({ profile: 'strict' });
  const universal = new api.UniversalRuntimeLoader({ profile: 'strict' });
  const manifest = new api.ValidatorManifestManager({ manager, root: process.cwd() });
  const compatibility = new api.ValidatorCompatibilityLab({ api, manager, universal, root: process.cwd() });
  const studio = new api.ValidatorStudioManager({ manager, universal, manifest, compatibility, root: process.cwd(), config: { discovery: { enabled: false } } });
  studio.registerSchema('users.create', { email: 'required|email', age: 'required|integer|min:13' }, { version: '1.0.0' });
  studio.registerStory('users.create.valid', 'users.create', { email: 'person@example.com', age: 18 }, { expected: { valid: true } });
  t.after(async () => { await studio.close(); await universal.close(); await manager.close(); });
  return studio;
}

function request(address, path, token = null, method = 'GET', body = null) {
  return new Promise((resolve, reject) => {
    const payload = body == null ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({ host: '127.0.0.1', port: address.port, path, method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}) } }, (res) => {
      const chunks = []; res.on('data', (chunk) => chunks.push(chunk)); res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null, headers: res.headers }); });
    });
    req.on('error', reject); if (payload) req.write(payload); req.end();
  });
}

test('Validation Studio registers, validates, analyzes, traces, and runs stories', async (t) => {
  const studio = await fixture(t);
  const validation = await studio.validate('users.create', { email: 'person@example.com', age: 18 });
  assert.equal(validation.isValid ?? validation.valid, true);
  const analysis = await studio.analyze('users.create');
  assert.equal(analysis.ok, true);
  const story = await studio.validateStory('users.create.valid');
  assert.equal(story.ok, true);
  const trace = await studio.trace('users.create', { email: 'bad', age: 10 });
  assert.equal(trace.ok, true);
  assert.equal(trace.result.isValid ?? trace.result.valid, false);
});

test('Studio server is loopback-only, authenticated, bounded, and starts explicitly', async (t) => {
  const studio = await fixture(t);
  assert.equal(studio.snapshot().server, null);
  const address = await studio.startServer({ host: '127.0.0.1', port: 0, token: 'test-token-1234567890' });
  const denied = await request(address, '/api/schemas');
  assert.equal(denied.status, 401);
  const allowed = await request(address, '/api/schemas', address.token);
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers['x-content-type-options'], 'nosniff');
  assert.equal(allowed.body.schemas.length, 1);
  const validated = await request(address, '/api/validate/users.create', address.token, 'POST', { data: { email: 'person@example.com', age: 18 } });
  assert.equal(validated.status, 200);
  assert.equal(validated.body.valid ?? validated.body.isValid, true);
  await assert.rejects(() => new api.ValidatorStudioServer({ studio, host: '0.0.0.0' }).start(), /remote validator studio binding/i);
});
