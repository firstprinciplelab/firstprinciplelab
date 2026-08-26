'use strict';

import path from 'node:path';
import {
  cloneSafe,
  readJson,
  redact,
  resolveInside,
  sha256,
  stableStringify,
  writeAtomic,
} from './support.js';

function withoutClass(entry) {
  const output = { ...entry };
  delete output.class;
  if (output.input) {
    output.input = Object.fromEntries(
      Object.entries(output.input).map(([name, contract]) => [name, contract.toJSON?.() || contract]),
    );
  }
  return redact(output);
}

function getPath(source, dotted) {
  let current = source;
  for (const segment of String(dotted || '').split('.').filter(Boolean)) {
    if (current == null || !Object.hasOwn(current, segment)) return undefined;
    current = current[segment];
  }
  return current;
}

export class SecurityManifestCompiler {
  constructor(options = {}) {
    this.registry = options.registry;
    this.adapters = options.adapters || {};
    this.analyzers = options.analyzers || {};
    this.resolveSecurity = options.security;
    this.maxBytes = Math.max(1, Number(options.maxBytes) || 16 * 1024 * 1024);
  }

  async compile(options = {}) {
    const security = typeof this.resolveSecurity === 'function' ? this.resolveSecurity() : this.resolveSecurity;
    const modules = [];
    for (const [id, adapter] of Object.entries(this.adapters)) {
      const probe = await adapter.probe({ deep: false, signal: options.signal });
      modules.push({
        id,
        available: probe.available,
        ok: probe.ok,
        binding: probe.binding || null,
        controls: probe.controls || [],
      });
    }
    const analyses = Object.create(null);
    const issues = [];
    for (const [id, analyzer] of Object.entries(this.analyzers)) {
      const result = await analyzer.analyze(options);
      analyses[id] = result;
      issues.push(...result.issues);
    }
    const stable = {
      schemaVersion: 1,
      studioVersion: '1.0.1',
      environment: String(options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development'),
      runtime: {
        profile: security?.profile?.name || security?.profile || security?.configuration?.profile || null,
        capabilityRevision: security?.capabilities?.revision ?? null,
        policyRevision: security?.policies?.revision ?? null,
        keyRevision: security?.keys?.revision ?? null,
      },
      definitions: this.registry.all().map(withoutClass),
      modules: modules.sort((a, b) => a.id.localeCompare(b.id)),
      analyses,
      issues: issues.map((issue) => redact(issue)),
    };
    const buildId = sha256(stableStringify(stable));
    const manifest = { ...stable, buildId };
    const bytes = Buffer.byteLength(stableStringify(manifest));
    if (bytes > this.maxBytes) throw new RangeError(`Security manifest exceeds ${this.maxBytes} bytes.`);
    return Object.freeze({ ...manifest, bytes });
  }
}

export class SecurityManifestValidator {
  constructor(options = {}) { this.maxBytes = Math.max(1, Number(options.maxBytes) || 16 * 1024 * 1024); }
  validate(manifest) {
    const issues = [];
    if (!manifest || typeof manifest !== 'object') {
      return { ok: false, issues: [{ code: 'SECURITY_MANIFEST_INVALID', severity: 'error' }] };
    }
    if (manifest.schemaVersion !== 1) issues.push({ code: 'SECURITY_MANIFEST_SCHEMA', severity: 'error' });
    const stable = { ...manifest };
    delete stable.buildId;
    delete stable.bytes;
    if (!manifest.buildId || sha256(stableStringify(stable)) !== manifest.buildId) {
      issues.push({ code: 'SECURITY_MANIFEST_HASH', severity: 'error' });
    }
    const serialized = stableStringify(manifest);
    if (Buffer.byteLength(serialized) > this.maxBytes) issues.push({ code: 'SECURITY_MANIFEST_BYTES', severity: 'error' });
    if (/(?:password|secret|privateKey|apiKey)"\s*:\s*"(?!\[REDACTED\])/i.test(serialized)) {
      issues.push({ code: 'SECURITY_MANIFEST_SECRET', severity: 'error' });
    }
    return { ok: !issues.some((issue) => issue.severity === 'error'), issues };
  }
}

export class SecurityManifestManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.path = resolveInside(this.root, options.path || 'storage/framework/security-studio/manifests/security-operations-studio.json');
    this.compiler = options.compiler;
    this.validator = options.validator || new SecurityManifestValidator(options);
  }
  async build(options = {}) { return this.compiler.compile(options); }
  async write(manifest) {
    const validation = this.validator.validate(manifest);
    if (!validation.ok) {
      const error = new Error('Security manifest validation failed.');
      error.issues = validation.issues;
      throw error;
    }
    await writeAtomic(this.path, `${stableStringify(manifest, 2)}\n`, { mode: 0o600 });
    return { ok: true, path: this.path, buildId: manifest.buildId, bytes: manifest.bytes };
  }
  async load() { return readJson(this.path, null); }
  async verify(options = {}) {
    const stored = await this.load();
    if (!stored) {
      return {
        ok: options.required !== true,
        missing: true,
        path: this.path,
        issues: options.required ? [{
          code: 'SECURITY_MANIFEST_MISSING',
          severity: 'error',
          remediation: 'Run: node raw security:manifest:build --write',
        }] : [],
      };
    }
    const result = this.validator.validate(stored);
    if (options.expected?.buildId && options.expected.buildId !== stored.buildId) {
      result.issues.push({ code: 'SECURITY_MANIFEST_DRIFT', severity: 'error' });
      result.ok = false;
    }
    return { ...result, missing: false, path: this.path, manifest: stored, buildId: stored.buildId };
  }
  async diff(current = null) {
    const stored = await this.load();
    const next = current || await this.build();
    return {
      ok: Boolean(stored) && stored.buildId === next.buildId,
      stored: stored?.buildId || null,
      current: next.buildId,
      changed: !stored || stored.buildId !== next.buildId,
    };
  }
}

function compare(actual, operator, expected) {
  if (operator === 'equals') return actual === expected;
  if (operator === 'not-equals') return actual !== expected;
  if (operator === 'exists') return actual !== undefined && actual !== null;
  if (operator === 'missing') return actual === undefined || actual === null;
  if (operator === 'gte') return Number(actual) >= Number(expected);
  if (operator === 'lte') return Number(actual) <= Number(expected);
  if (operator === 'includes') return Array.isArray(actual) ? actual.includes(expected) : String(actual || '').includes(String(expected));
  if (operator === 'matches') return new RegExp(String(expected)).test(String(actual || ''));
  return false;
}

export class SecurityBaselineComparator {
  compare(baseline, snapshot) {
    const contract = typeof baseline?.describe === 'function' ? baseline.describe() : baseline;
    const findings = contract.rules.map((rule) => {
      const actual = getPath(snapshot, rule.path);
      const ok = compare(actual, rule.operator, rule.expected);
      return { ...cloneSafe(rule), actual: redact(actual), ok };
    });
    return {
      ok: findings.every((entry) => entry.ok),
      baseline: contract.id,
      version: contract.version,
      findings,
      failed: findings.filter((entry) => !entry.ok),
    };
  }
}
