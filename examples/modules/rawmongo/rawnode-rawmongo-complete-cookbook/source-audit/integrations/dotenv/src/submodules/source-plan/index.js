"use strict";

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const fsp = fs.promises;

export const SOURCE_ROLE_ORDER = Object.freeze({
  bootstrap: 100,
  fragment: 200,
  environment: 300,
  local: 400,
  "environment-local": 500,
  secret: 600,
  process: 1000,
});

const DEFAULT_FRAGMENT_PATTERN = /\.env(?:\.enc)?$/i;
const DEFAULT_PROTECTED_KEYS = Object.freeze([
  "APP_ENV",
  "NODE_ENV",
  "DOTENV_*",
]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toArray(value) {
  if (value === undefined || value === null || value === false || value === "") return [];
  return Array.isArray(value) ? value.filter(Boolean) : [value];
}

function normalizePolicy(value, fallback = "error") {
  const normalized = String(value || fallback).trim().toLowerCase();
  if (normalized === "ignore" || normalized === "allow" || normalized === "off") return "ignore";
  if (normalized === "warn" || normalized === "warning") return "warn";
  return "error";
}

function normalizeEnvironment(value) {
  const env = String(value || process.env.APP_ENV || process.env.NODE_ENV || "development").trim();
  return env || "development";
}

function pathInside(root, candidate) {
  const rel = path.relative(root, candidate);
  return rel === "" || (!rel.startsWith(`..${path.sep}`) && rel !== ".." && !path.isAbsolute(rel));
}

function resolveCandidate(root, candidate, fallback) {
  const raw = candidate === undefined || candidate === null || candidate === "" ? fallback : candidate;
  if (raw === false || raw === null || raw === undefined || raw === "") return null;
  const value = String(raw);
  return path.isAbsolute(value) ? path.normalize(value) : path.resolve(root, value);
}

function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
}

function fingerprint(value) {
  return `sha256:${crypto.createHash("sha256").update(stableStringify(value)).digest("hex")}`;
}

function compareLexical(a, b) {
  return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
}

function globMatch(value, pattern) {
  const escaped = String(pattern)
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`).test(value);
}

function matchesProtectedKey(key, patterns = DEFAULT_PROTECTED_KEYS) {
  return toArray(patterns).some((pattern) => globMatch(String(key), String(pattern)));
}

function publicSource(source) {
  return Object.freeze({
    id: source.id,
    role: source.role,
    priority: source.priority,
    path: source.path,
    relativePath: source.relativePath,
    exists: source.exists,
    required: source.required,
    encrypted: source.encrypted,
  });
}

async function inspectCandidate(root, input, options = {}) {
  const resolved = resolveCandidate(root, input.path, null);
  if (!resolved) return null;

  if (options.enforceRoot !== false && !pathInside(root, resolved)) {
    const error = new Error(`Dotenv source escapes the configured root: ${resolved}`);
    error.code = "DOTENV_SOURCE_OUTSIDE_ROOT";
    error.path = resolved;
    throw error;
  }

  let stat = null;
  let realPath = null;
  try {
    stat = await fsp.stat(resolved);
    if (!stat.isFile()) {
      const error = new Error(`Dotenv source is not a regular file: ${resolved}`);
      error.code = "DOTENV_SOURCE_NOT_FILE";
      throw error;
    }
    realPath = await fsp.realpath(resolved);
    if (options.enforceRoot !== false && !pathInside(root, realPath)) {
      const error = new Error(`Dotenv source symlink resolves outside the configured root: ${resolved}`);
      error.code = "DOTENV_SOURCE_SYMLINK_OUTSIDE_ROOT";
      error.path = resolved;
      error.realPath = realPath;
      throw error;
    }
  } catch (error) {
    if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
  }

  return {
    id: input.id,
    role: input.role,
    priority: input.priority,
    path: resolved,
    realPath,
    relativePath: path.relative(root, resolved) || path.basename(resolved),
    exists: !!stat,
    required: input.required === true,
    encrypted: resolved.endsWith(".enc"),
    size: stat?.size || 0,
    mtimeMs: stat?.mtimeMs || null,
  };
}

function addWatchTarget(targets, candidate) {
  if (!candidate?.path) return;
  const normalized = {
    kind: candidate.kind || "directory",
    path: path.resolve(candidate.path),
    names: Array.isArray(candidate.names) ? [...new Set(candidate.names.filter(Boolean).map(String))].sort(compareLexical) : null,
    pattern: candidate.pattern instanceof RegExp ? candidate.pattern.source : (candidate.pattern || null),
  };

  const existing = targets.find((item) => item.kind === normalized.kind && item.path === normalized.path && item.pattern === normalized.pattern);
  if (!existing) {
    targets.push(normalized);
    return;
  }

  if (existing.names && normalized.names) {
    existing.names = [...new Set([...existing.names, ...normalized.names])].sort(compareLexical);
  } else if (!normalized.names) {
    existing.names = null;
  }
}

async function discoverFragments(root, fragmentDirectory, options = {}) {
  if (options.fragments === false || !fragmentDirectory) return [];

  const maxFragments = Math.max(1, Number(options.maxFragments || 256));
  const pattern = options.fragmentPattern instanceof RegExp
    ? options.fragmentPattern
    : DEFAULT_FRAGMENT_PATTERN;

  let entries;
  try {
    entries = await fsp.readdir(fragmentDirectory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return [];
    throw error;
  }

  const names = entries
    .filter((entry) => entry.isFile() && pattern.test(entry.name))
    .map((entry) => entry.name)
    .sort(compareLexical);

  if (names.length > maxFragments) {
    const error = new Error(`Dotenv fragment limit exceeded (${names.length} > ${maxFragments}) in ${fragmentDirectory}`);
    error.code = "DOTENV_TOO_MANY_FRAGMENTS";
    throw error;
  }

  return names.map((name, index) => ({
    id: `fragment:${name}`,
    role: "fragment",
    priority: SOURCE_ROLE_ORDER.fragment + index / 1000,
    path: path.join(fragmentDirectory, name),
    required: false,
  }));
}

function normalizeSecretFiles(root, options = {}) {
  const configured = options.secretFiles !== undefined
    ? toArray(options.secretFiles)
    : toArray(options.secretFile === undefined ? ".env.secrets.local" : options.secretFile);

  return configured.map((file, index) => ({
    id: `secret:${index}:${path.basename(String(file))}`,
    role: "secret",
    priority: SOURCE_ROLE_ORDER.secret + index / 1000,
    path: resolveCandidate(root, file, null),
    required: options.requireSecretFile === true,
  }));
}

/**
 * Build a deterministic, root-confined dotenv source plan.
 *
 * Load order (lowest to highest precedence):
 * bootstrap -> fragments -> environment -> local -> environment-local -> secrets.
 * Process environment precedence is applied by the loader after all file layers.
 */
export async function createSourcePlan(options = {}) {
  const root = path.resolve(options.root || options.cwd || process.cwd());
  const env = normalizeEnvironment(options.env || options.environment);
  const enforceRoot = options.enforceRoot !== false;
  const missingFilePolicy = normalizePolicy(options.missingFilePolicy, "ignore");

  const baseFile = resolveCandidate(root, options.baseFile || options.path, ".env");
  const fragmentDirectory = resolveCandidate(root, options.fragmentDirectory, ".env.d");
  const environmentDirectory = resolveCandidate(root, options.environmentDirectory, ".env.environments");
  const envFile = options.envFile === false
    ? null
    : resolveCandidate(root, options.envFile, environmentDirectory ? path.join(environmentDirectory, `${env}.env`) : `.env.${env}`);
  const localFile = options.localFile === false ? null : resolveCandidate(root, options.localFile, ".env.local");
  const envLocalFile = options.envLocalFile === false ? null : resolveCandidate(root, options.envLocalFile, `.env.${env}.local`);

  for (const candidate of [baseFile, fragmentDirectory, environmentDirectory, envFile, localFile, envLocalFile]) {
    if (candidate && enforceRoot && !pathInside(root, candidate)) {
      const error = new Error(`Dotenv path escapes the configured root: ${candidate}`);
      error.code = "DOTENV_SOURCE_OUTSIDE_ROOT";
      throw error;
    }
  }

  const candidates = [];
  if (baseFile) {
    candidates.push({
      id: "bootstrap",
      role: "bootstrap",
      priority: SOURCE_ROLE_ORDER.bootstrap,
      path: baseFile,
      required: options.requireBaseFile === true,
    });
  }

  const fragmentCandidates = await discoverFragments(root, fragmentDirectory, {
    ...options,
    fragments: options.fragments !== false,
  });
  candidates.push(...fragmentCandidates);

  if (envFile) {
    candidates.push({
      id: `environment:${env}`,
      role: "environment",
      priority: SOURCE_ROLE_ORDER.environment,
      path: envFile,
      required: options.requireEnvironmentFile === true,
    });
  }

  if (localFile) {
    candidates.push({
      id: "local",
      role: "local",
      priority: SOURCE_ROLE_ORDER.local,
      path: localFile,
      required: false,
    });
  }

  if (envLocalFile) {
    candidates.push({
      id: `environment-local:${env}`,
      role: "environment-local",
      priority: SOURCE_ROLE_ORDER["environment-local"],
      path: envLocalFile,
      required: false,
    });
  }

  candidates.push(...normalizeSecretFiles(root, options));

  const inspected = [];
  const seenPaths = new Set();
  for (const candidate of candidates) {
    if (!candidate?.path) continue;
    const canonical = path.resolve(candidate.path);
    if (seenPaths.has(canonical)) continue;
    seenPaths.add(canonical);
    const source = await inspectCandidate(root, candidate, { enforceRoot });
    if (source) inspected.push(source);
  }

  const missing = inspected.filter((source) => !source.exists);
  const requiredMissing = missing.filter((source) => source.required);
  const policyMissing = missingFilePolicy === "error" ? missing : requiredMissing;
  if (policyMissing.length > 0) {
    const error = new Error(`Missing dotenv source${policyMissing.length === 1 ? "" : "s"}: ${policyMissing.map((item) => item.relativePath).join(", ")}`);
    error.code = "DOTENV_SOURCE_MISSING";
    error.sources = policyMissing.map(publicSource);
    throw error;
  }

  const sources = inspected
    .filter((source) => source.exists)
    .sort((a, b) => a.priority - b.priority || compareLexical(a.path, b.path));

  const watchTargets = [];
  const rootNames = [
    baseFile,
    localFile,
    envLocalFile,
    fragmentDirectory,
    environmentDirectory,
    ...normalizeSecretFiles(root, options).map((item) => item.path),
  ]
    .filter(Boolean)
    .filter((candidate) => path.dirname(candidate) === root)
    .map((candidate) => path.basename(candidate));
  addWatchTarget(watchTargets, { path: root, names: rootNames });

  if (fragmentDirectory) {
    addWatchTarget(watchTargets, { path: fragmentDirectory, pattern: DEFAULT_FRAGMENT_PATTERN });
  }

  if (environmentDirectory && envFile && path.dirname(envFile) === environmentDirectory) {
    addWatchTarget(watchTargets, { path: environmentDirectory, names: [path.basename(envFile)] });
  } else if (envFile) {
    addWatchTarget(watchTargets, { path: path.dirname(envFile), names: [path.basename(envFile)] });
  }

  for (const source of sources) {
    addWatchTarget(watchTargets, { path: path.dirname(source.path), names: [path.basename(source.path)] });
  }

  const planCore = {
    version: 1,
    root,
    env,
    processEnvPrecedence: options.processEnvPrecedence !== false,
    sources: sources.map(publicSource),
    missing: missing.map(publicSource),
    watchTargets,
  };

  const plan = {
    ...planCore,
    createdAt: new Date().toISOString(),
    sourceFiles: sources.map((source) => source.path),
    fingerprint: fingerprint(planCore),
  };

  return Object.freeze({
    ...plan,
    sources: Object.freeze(plan.sources),
    missing: Object.freeze(plan.missing),
    sourceFiles: Object.freeze(plan.sourceFiles),
    watchTargets: Object.freeze(plan.watchTargets.map((target) => Object.freeze({ ...target, names: target.names ? Object.freeze([...target.names]) : null }))),
  });
}

function diagnostic(level, code, message, extra = {}) {
  return { level, code, message, ...extra };
}

function severityForPolicy(policy) {
  return normalizePolicy(policy, "error") === "warn" ? "warning" : "error";
}

function sourceReference(source, entry = {}) {
  return {
    sourceId: source.id,
    role: source.role,
    priority: source.priority,
    path: source.path,
    relativePath: source.relativePath,
    encrypted: source.encrypted === true,
    line: entry.line || null,
  };
}

function isExpectedOverride(previous, next) {
  if (!previous || !next) return false;
  const previousRank = SOURCE_ROLE_ORDER[previous.role] ?? previous.priority ?? 0;
  const nextRank = SOURCE_ROLE_ORDER[next.role] ?? next.priority ?? 0;
  return nextRank > previousRank;
}

/**
 * Merge already-parsed, unexpanded file layers while retaining provenance.
 * Values are intentionally absent from diagnostics/provenance to prevent leakage.
 */
export function mergeLayerMaps(layers, options = {}) {
  const merged = Object.create(null);
  const provenance = Object.create(null);
  const overrides = [];
  const diagnostics = [];
  const duplicatePolicy = normalizePolicy(options.duplicatePolicy, "error");
  const sameLayerPolicy = normalizePolicy(options.sameLayerDuplicatePolicy || duplicatePolicy, duplicatePolicy);
  const protectedKeys = options.protectedKeys || DEFAULT_PROTECTED_KEYS;

  for (const layer of layers || []) {
    const source = layer.source || {};
    const map = layer.map || {};
    const entries = layer.entries || {};

    for (const key of Object.keys(map)) {
      const currentRef = sourceReference(source, entries[key]);
      const previous = provenance[key];

      if (previous) {
        const expected = isExpectedOverride(previous.current, currentRef);
        const sameRole = previous.current.role === currentRef.role;
        const policy = sameRole ? sameLayerPolicy : duplicatePolicy;
        const protectedOverride = matchesProtectedKey(key, protectedKeys) && previous.current.role === "bootstrap" && currentRef.role !== "bootstrap";

        const override = {
          key,
          expected,
          protected: protectedOverride,
          from: previous.current,
          to: currentRef,
        };
        overrides.push(override);

        if (protectedOverride) {
          diagnostics.push(diagnostic(
            "error",
            "DOTENV_PROTECTED_KEY_OVERRIDE",
            `Protected bootstrap key '${key}' cannot be overridden by ${currentRef.relativePath || currentRef.path}.`,
            { key, from: previous.current, to: currentRef }
          ));
        } else if (sameRole && policy !== "ignore") {
          const level = severityForPolicy(policy);
          diagnostics.push(diagnostic(
            level,
            "DOTENV_SAME_LAYER_DUPLICATE",
            `Key '${key}' is defined more than once in the '${currentRef.role}' layer.`,
            { key, from: previous.current, to: currentRef }
          ));
        } else if (!expected && policy !== "ignore") {
          const level = severityForPolicy(policy);
          diagnostics.push(diagnostic(
            level,
            "DOTENV_UNEXPECTED_OVERRIDE",
            `Key '${key}' has an unexpected override order.`,
            { key, from: previous.current, to: currentRef }
          ));
        }

        previous.chain.push(currentRef);
        previous.current = currentRef;
      } else {
        provenance[key] = {
          key,
          current: currentRef,
          chain: [currentRef],
        };
      }

      merged[key] = map[key];
    }
  }

  return { merged, provenance, overrides, diagnostics };
}

/**
 * Overlay the externally supplied process environment without allowing values
 * committed by a previous dotenv snapshot to become permanent fake overrides.
 * Callers should pass a baseline captured before the first dotenv commit.
 */
export function overlayProcessEnvironment(map, provenance, processEnv, options = {}) {
  const merged = Object.assign(Object.create(null), map || {});
  const nextProvenance = Object.create(null);
  for (const [key, value] of Object.entries(provenance || {})) {
    nextProvenance[key] = {
      key,
      current: value.current ? { ...value.current } : null,
      chain: Array.isArray(value.chain) ? value.chain.map((item) => ({ ...item })) : [],
    };
  }

  const overrides = [];
  if (options.processEnvPrecedence === false) {
    return { merged, provenance: nextProvenance, overrides };
  }

  const baseline = processEnv || {};
  const includeProcessOnly = options.includeProcessOnly === true;
  const keys = includeProcessOnly
    ? new Set([...Object.keys(merged), ...Object.keys(baseline)])
    : new Set(Object.keys(merged));

  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(baseline, key)) continue;
    const value = baseline[key];
    if (value === undefined || value === null) continue;

    const processRef = {
      sourceId: "process-env",
      role: "process",
      priority: SOURCE_ROLE_ORDER.process,
      path: null,
      relativePath: null,
      encrypted: false,
      line: null,
    };

    const previous = nextProvenance[key];
    if (previous) {
      overrides.push({ key, expected: true, protected: false, from: previous.current, to: processRef });
      previous.current = processRef;
      previous.chain.push(processRef);
    } else {
      nextProvenance[key] = { key, current: processRef, chain: [processRef] };
    }

    merged[key] = String(value);
  }

  return { merged, provenance: nextProvenance, overrides };
}

export function sourcePlanAcceptsEvent(target, filename) {
  if (!target) return false;
  if (!filename) return true;
  const name = String(filename);
  if (Array.isArray(target.names) && target.names.length > 0 && target.names.includes(name)) return true;
  if (target.pattern) {
    try {
      return new RegExp(target.pattern, "i").test(name);
    } catch {
      return false;
    }
  }
  return !target.names;
}

export function summarizeSourcePlan(plan) {
  if (!plan) return null;
  return {
    version: plan.version,
    root: plan.root,
    env: plan.env,
    fingerprint: plan.fingerprint,
    sourceCount: plan.sources?.length || 0,
    missingCount: plan.missing?.length || 0,
    files: (plan.sources || []).map((source) => ({
      role: source.role,
      relativePath: source.relativePath,
      encrypted: source.encrypted === true,
    })),
  };
}

export default {
  SOURCE_ROLE_ORDER,
  createSourcePlan,
  mergeLayerMaps,
  overlayProcessEnvironment,
  sourcePlanAcceptsEvent,
  summarizeSourcePlan,
};
