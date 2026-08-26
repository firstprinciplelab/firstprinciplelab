'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const runtimeRoot = await locateRuntimeRoot(testDirectory);
const fixtures = path.join(testDirectory, 'fixtures');
const entrypoints = Object.freeze({
  '#microservice': 'src/microservice/index.js',
  '#microservice/contracts': 'src/microservice/contracts/index.js',
  '#microservice/discovery': 'src/microservice/discovery/index.js',
  '#microservice/resilience': 'src/microservice/resilience/index.js',
  '#microservice/transports': 'src/microservice/transport/index.js',
  '#microservice/workflows': 'src/microservice/workflow/index.js',
  '#microservice/security': 'src/microservice/security/index.js',
  '#microservice/testing': 'src/microservice/testing/index.js',
  '#microservice/provider': 'src/microservice/integrations/MicroserviceServiceProvider.js',
  '#microservice/config': 'config/microservice.js',
});

const runtime = await import(pathToFileURL(path.join(runtimeRoot, entrypoints['#microservice'])).href);

test('v1 public entrypoints, exports, methods and API levels remain available', async () => {
  for (const manifestName of ['PUBLIC_API_BASELINE.json', 'PUBLIC_API.json']) {
    const manifest = JSON.parse(await readFile(path.join(fixtures, manifestName), 'utf8'));
    for (const [specifier, surface] of Object.entries(manifest.surfaces || {})) {
      const relative = entrypoints[specifier];
      assert.ok(relative, `${manifestName}: unsupported entrypoint ${specifier}`);
      const module = await import(`${pathToFileURL(path.join(runtimeRoot, relative)).href}?test=${Date.now()}-${encodeURIComponent(specifier)}`);
      for (const [name, expected] of Object.entries(surface.exports || {})) {
        assert.ok(name in module, `${manifestName}: missing ${specifier} export ${name}`);
        const actual = describe(module[name]);
        assert.equal(actual.kind, expected.kind, `${manifestName}: ${specifier}:${name} kind`);
        for (const method of expected.static || []) assert.ok(actual.static.includes(method), `${manifestName}: ${name}.${method} static`);
        for (const method of expected.prototype || []) assert.ok(actual.prototype.includes(method), `${manifestName}: ${name}.${method}`);
        for (const accessor of expected.accessors || []) assert.ok(actual.accessors.includes(accessor), `${manifestName}: ${name}.${accessor} accessor`);
      }
    }
  }
  assert.equal(runtime.RAWNODE_MICROSERVICE_API_LEVEL, 1);
  assert.equal(runtime.RAWNODE_MICROSERVICE_CONTRACT_LEVEL, 1);
  assert.equal(runtime.RAWNODE_MICROSERVICE_ENVELOPE_VERSION, 1);
  assert.equal(runtime.RAWNODE_MICROSERVICE_VERSION, '1.1.0');
});

async function locateRuntimeRoot(start) {
  let current = path.resolve(start);
  for (let depth = 0; depth < 12; depth++) {
    for (const candidate of [current, path.join(current, 'overlay')]) {
      try {
        await access(path.join(candidate, 'src/microservice/index.js'));
        return candidate;
      } catch {}
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error(`Unable to locate RawNode Microservice runtime from ${start}.`);
}

function describe(value) {
  const kind = value === null ? 'null' : typeof value;
  if (typeof value !== 'function') return { kind, static: [], prototype: [], accessors: [] };
  const classLike = /^class\s/u.test(Function.prototype.toString.call(value));
  const descriptors = classLike ? Object.getOwnPropertyDescriptors(value.prototype || {}) : {};
  return {
    kind: classLike ? 'class' : 'function',
    static: Object.getOwnPropertyNames(value).filter((name) => !['length','name','prototype','arguments','caller'].includes(name)),
    prototype: Object.entries(descriptors).filter(([name, descriptor]) => name !== 'constructor' && typeof descriptor.value === 'function').map(([name]) => name),
    accessors: Object.entries(descriptors).filter(([name, descriptor]) => name !== 'constructor' && (typeof descriptor.get === 'function' || typeof descriptor.set === 'function')).map(([name]) => name),
  };
}
