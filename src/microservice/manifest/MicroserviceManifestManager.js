'use strict';

import path from 'node:path';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { sha256, stableStringify } from '../support/safe.js';
import { ContractViolationError } from '../errors/MicroserviceError.js';

export class MicroserviceManifestManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.path = inside(this.root, options.path || 'storage/framework/microservices/manifest.json');
    this.compiler = options.compiler;
    this.maxBytes = Math.max(1, Number(options.maxBytes) || 32 * 1024 * 1024);
    this.last = null;
  }
  async build(context = {}) {
    const manifest = await this.compiler.compile(context);
    this.validate(manifest);
    this.last = manifest;
    if (context.write === true) await this.write(manifest, context.path);
    return manifest;
  }
  async write(manifest, target = null) {
    const file = inside(this.root, target || this.path);
    await mkdir(path.dirname(file), { recursive: true });
    const body = `${JSON.stringify(manifest, null, 2)}\n`;
    if (Buffer.byteLength(body) > this.maxBytes) throw new ContractViolationError('Microservice manifest exceeds the configured write limit.', { code: 'MICROSERVICE_MANIFEST_TOO_LARGE' });
    const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temporary, body, { mode: 0o600 });
    await rename(temporary, file);
    return file;
  }
  async read(target = null) {
    const file = inside(this.root, target || this.path);
    const data = await readFile(file);
    if (data.length > this.maxBytes) throw new ContractViolationError('Stored microservice manifest is too large.', { code: 'MICROSERVICE_MANIFEST_TOO_LARGE' });
    return JSON.parse(data.toString('utf8'));
  }
  validate(manifest) {
    const issues = [];
    if (!manifest || typeof manifest !== 'object') issues.push({ level: 'error', code: 'MICROSERVICE_MANIFEST_INVALID' });
    if (manifest?.schemaVersion !== 1) issues.push({ level: 'error', code: 'MICROSERVICE_MANIFEST_SCHEMA' });
    if (manifest?.schema !== 'rawnode.microservice.deployment-manifest/v1') issues.push({ level: 'error', code: 'MICROSERVICE_MANIFEST_KIND' });
    const copy = manifest ? { ...manifest } : {};
    delete copy.fingerprint; delete copy.bytes;
    if (manifest?.fingerprint !== sha256(stableStringify(copy))) issues.push({ level: 'error', code: 'MICROSERVICE_MANIFEST_FINGERPRINT' });
    const text = stableStringify(manifest || {});
    if (Buffer.byteLength(text) > this.maxBytes) issues.push({ level: 'error', code: 'MICROSERVICE_MANIFEST_BYTES' });
    if (/"(?:secret|password|privateKey|authorization|cookie)"\s*:/i.test(text)) issues.push({ level: 'error', code: 'MICROSERVICE_MANIFEST_SECRET_LEAK' });
    return { ok: !issues.some((entry) => entry.level === 'error'), issues };
  }
  async verify(options = {}) {
    const manifest = options.manifest || await this.read(options.path);
    const result = this.validate(manifest);
    return { ...result, manifest: result.ok || options.includeInvalid ? manifest : undefined, path: options.path || this.path };
  }
  snapshot() { return { path: this.path, maxBytes: this.maxBytes, loaded: !!this.last, fingerprint: this.last?.fingerprint || null }; }
}
function inside(root, candidate) { const resolved = path.isAbsolute(candidate) ? path.resolve(candidate) : path.resolve(root, candidate); const relative = path.relative(root, resolved); if (relative.startsWith('..') || path.isAbsolute(relative)) throw new ContractViolationError('Manifest path resolves outside the application root.', { code: 'MICROSERVICE_MANIFEST_PATH_OUTSIDE_ROOT' }); return resolved; }
export default MicroserviceManifestManager;
