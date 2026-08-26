"use strict";
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import vm from "vm";
import crypto from "crypto";
import worker_threads from "worker_threads";
import os from "os";
import { EventEmitter } from "events";
import { pathToFileURL } from "url";
import { createRequire } from "module";
import { performance } from "perf_hooks";
import { parentPort, workerData } from "worker_threads";
import { installEnterpriseControlPlane } from "./enterprise-control-plane.js";
import { resolveCompatibilityProfile } from "../../enterprise/compatibility/CompatibilityProfile.js";
import { ConfigError, ConfigValidationError } from "../../enterprise/errors/ConfigError.js";
import { BoundedLRU } from "../../enterprise/runtime/BoundedLRU.js";
import { LifecycleController } from "../../enterprise/runtime/LifecycleController.js";
import { loadEnvironmentFiles } from "../../enterprise/env/EnvFile.js";
import { validateSchemaSnapshot, schemaContainsFunctions } from "../../enterprise/schema/SchemaCompiler.js";
import { SchemaValidationPool } from "../../enterprise/schema/SchemaValidationPool.js";
import { SchemaRegistry } from "../../enterprise/schema/SchemaRegistry.js";
import { generateTypeDeclarations } from "../../enterprise/schema/TypeGenerator.js";
import { PluginManager } from "../../enterprise/plugins/PluginManager.js";
import { SecretManager } from "../../enterprise/secrets/SecretManager.js";
import { LastKnownGoodStore, atomicWrite } from "../../enterprise/persistence/LastKnownGoodStore.js";
import { createCallableFacade, describePublicSurface } from "../../public/surface.js";
import { installEnterpriseRuntime } from "../../enterprise/install.js";
import { ConfigKernel } from "../../enterprise/kernel/ConfigKernel.js";


import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// const require = createRequire(import.meta.url);
// const { createRequire } = require('module');



// src/submodules/core/index.js
/**
 * rawnode-config (core) — zero dependency
 * Node >= 18
 */
// moved import for { EventEmitter }// moved import for fs// moved import for fsp// moved import for path// moved import for { pathToFileURL }// moved import for vm// moved import for crypto// moved import for { createRequire }// moved import for { performance }// moved import for worker_threads // used conditionally for schema validation// moved import for os

const BUILTIN_DANGEROUS_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const DEFAULT_DEBOUNCE_MS = 100;
const PATH_TOKEN_CACHE = new BoundedLRU(4096);

/** ------------------------------------------------------------------------
 * Small utilities (declared before use)
 * ---------------------------------------------------------------------- */

function isPlainObject(x) {
    if (x === null || typeof x !== "object") return false;
    const proto = Object.getPrototypeOf(x);
    return proto === Object.prototype || proto === null;
}

function isPrimitive(x) {
    const t = typeof x;
    return x === null || t === "string" || t === "number" || t === "boolean" || t === "bigint" || t === "symbol" || t === "undefined" || t === "function";
}

function deepFreeze(obj) {
    if (isPrimitive(obj) || ArrayBuffer.isView(obj)) return obj;
    const seen = new Set();
    const stack = [obj];
    while (stack.length) {
        const cur = stack.pop();
        if (!cur || typeof cur !== "object" || seen.has(cur) || ArrayBuffer.isView(cur)) continue;
        seen.add(cur);
        for (const k of Object.keys(cur)) {
            const v = cur[k];
            if (v && typeof v === "object" && !Object.isFrozen(v)) stack.push(v);
        }
        Object.freeze(cur);
    }
    return obj;
}

function safeClone(obj, seen = new WeakMap()) {
    if (isPrimitive(obj)) return obj;
    if (seen.has(obj)) return seen.get(obj);
    if (obj instanceof Date) return new Date(obj.getTime());
    if (obj instanceof RegExp) return new RegExp(obj.source, obj.flags);
    if (obj instanceof URL) return new URL(obj.href);
    if (Buffer.isBuffer(obj)) return Buffer.from(obj);
    if (ArrayBuffer.isView(obj)) return new obj.constructor(obj);
    if (Array.isArray(obj)) {
        const out = [];
        seen.set(obj, out);
        for (const value of obj) out.push(safeClone(value, seen));
        return out;
    }
    const out = Object.create(Object.getPrototypeOf(obj) === null ? null : Object.prototype);
    seen.set(obj, out);
    for (const k of Object.keys(obj)) {
        if (BUILTIN_DANGEROUS_KEYS.has(k)) continue;
        out[k] = safeClone(obj[k], seen);
    }
    return out;
}

function redactValue(value) {
    if (value === null || value === undefined) return value;
    const t = typeof value;
    if (t === "string") return "***";
    if (t === "number") return 0;
    if (t === "boolean") return false;
    if (Array.isArray(value)) return value.map(() => "***");
    if (isPlainObject(value)) {
        const out = {};
        for (const k of Object.keys(value)) out[k] = "***";
        return out;
    }
    return "***";
}

function shouldRedact(pathStr, redactPaths) {
    if (!Array.isArray(redactPaths) || redactPaths.length === 0) return false;
    for (const rawMask of redactPaths) {
        const mask = String(rawMask || "");
        if (!mask) continue;
        if (pathStr === mask || pathStr.startsWith(mask + ".") || pathStr.startsWith(mask + "[")) return true;
        if (mask.includes("*")) {
            const escaped = mask
                .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
                .replace(/\*\*/g, ".*")
                .replace(/\*/g, "[^.\[\]]+");
            if (new RegExp(`^${escaped}(?:$|\\.|\\[)`).test(pathStr)) return true;
        }
    }
    return false;
}
// For diff paths that may include array indices (e.g., 'secrets[0].token'),
// treat both '.' and '[' as valid boundary characters for prefix matching.
function shouldRedactForDiffOLD(pathStr, redactPaths) {
    if (!Array.isArray(redactPaths) || redactPaths.length === 0) return false;
    for (const mask of redactPaths) {
        if (pathStr === mask) return true;
        if (pathStr.startsWith(mask + ".")) return true;
        if (pathStr.startsWith(mask + "[")) return true;
    }
    return false;
}

// For diff paths that may include array indices (e.g., 'secrets[0].token'),
// treat both '.' and '[' as valid boundary characters for prefix matching.
function shouldRedactForDiff(pathStr, redactPaths) {
    if (!Array.isArray(redactPaths) || redactPaths.length === 0) return false;
    for (const mask of redactPaths) {
        if (pathStr === mask) return true;
        if (pathStr.startsWith(mask + ".")) return true;
        if (pathStr.startsWith(mask + "[")) return true;
    }
    return false;
}

function redactClone(obj, redactPaths) {
    if (!Array.isArray(redactPaths) || redactPaths.length === 0) return safeClone(obj);
    const clone = Array.isArray(obj) ? [] : {};
    const walk = (src, dst, base) => {
        if (shouldRedact(base, redactPaths)) {
            const red = redactValue(src);
            if (Array.isArray(dst)) {
                dst.splice(0, dst.length, ...[].concat(red));
            } else {
                if (isPlainObject(red)) {
                    for (const k of Object.keys(red)) dst[k] = red[k];
                } else {
                    // replace object with primitive mask
                    // eslint-disable-next-line no-param-reassign
                    dst = red;
                }
            }
            return dst;
        }
        if (Array.isArray(src)) {
            for (let i = 0; i < src.length; i += 1) {
                const nextBase = base ? `${base}[${i}]` : `[${i}]`;
                if (shouldRedact(nextBase, redactPaths)) {
                    dst[i] = redactValue(src[i]);
                } else if (isPrimitive(src[i])) {
                    dst[i] = src[i];
                } else {
                    dst[i] = Array.isArray(src[i]) ? [] : {};
                    walk(src[i], dst[i], nextBase);
                }
            }
            return dst;
        }
        if (isPlainObject(src)) {
            for (const k of Object.keys(src)) {
                const nextBase = base ? `${base}.${k}` : k;
                if (shouldRedact(nextBase, redactPaths)) {
                    dst[k] = redactValue(src[k]);
                } else if (isPrimitive(src[k])) {
                    dst[k] = src[k];
                } else {
                    dst[k] = Array.isArray(src[k]) ? [] : {};
                    walk(src[k], dst[k], nextBase);
                }
            }
            return dst;
        }
        return src;
    };
    return walk(obj, clone, "") || clone;
}

function parseJSONC(str) {
    // Strip // and /* */ outside strings, preserving line/col where possible
    let i = 0;
    const len = str.length;
    let out = "";
    let inStr = false;
    let strCh = "";
    let esc = false;
    let inSLComment = false;
    let inMLComment = false;
    while (i < len) {
        const ch = str[i];
        const next = i + 1 < len ? str[i + 1] : "";
        if (inSLComment) {
            if (ch === "\n") {
                inSLComment = false;
                out += ch;
            }
            i += 1;
            continue;
        }
        if (inMLComment) {
            if (ch === "*" && next === "/") {
                inMLComment = false;
                i += 2;
                continue;
            }
            // Preserve newlines to keep line numbers roughly aligned
            if (ch === "\n") out += "\n";
            i += 1;
            continue;
        }
        if (inStr) {
            out += ch;
            if (esc) {
                esc = false;
            } else if (ch === "\\") {
                esc = true;
            } else if (ch === strCh) {
                inStr = false;
                strCh = "";
            }
            i += 1;
            continue;
        }
        // not in string/comment
        if (ch === '"' || ch === "'") {
            inStr = true;
            strCh = ch;
            out += ch;
            i += 1;
            continue;
        }
        if (ch === "/" && next === "/") {
            inSLComment = true;
            i += 2;
            continue;
        }
        if (ch === "/" && next === "*") {
            inMLComment = true;
            i += 2;
            continue;
        }
        out += ch;
        i += 1;
    }
    return JSON.parse(out);
}

function parsePathTokens(expr) {
    // Supports dot and bracket with quotes: a.b["x.y"][0]
    // Returns array of keys (string or number)
    const tokens = [];
    let i = 0;
    const s = expr.trim();
    let cur = "";
    let inBracket = false;
    let inQuote = false;
    let qch = "";
    let esc = false;
    while (i < s.length) {
        const ch = s[i];
        if (inBracket) {
            if (inQuote) {
                if (esc) {
                    cur += ch;
                    esc = false;
                } else if (ch === "\\") {
                    esc = true;
                } else if (ch === qch) {
                    inQuote = false;
                } else {
                    cur += ch;
                }
                i += 1;
                continue;
            }
            if (ch === '"' || ch === "'") {
                inQuote = true;
                qch = ch;
                i += 1;
                continue;
            }
            if (ch === "]") {
                const trimmed = cur.trim();
                if (/^\d+$/.test(trimmed)) {
                    tokens.push(Number(trimmed));
                } else {
                    tokens.push(trimmed);
                }
                cur = "";
                inBracket = false;
                i += 1;
                continue;
            }
            cur += ch;
            i += 1;
            continue;
        }
        if (ch === ".") {
            if (cur.length) tokens.push(cur);
            cur = "";
            i += 1;
            continue;
        }
        if (ch === "[") {
            if (cur.length) {
                tokens.push(cur);
                cur = "";
            }
            inBracket = true;
            i += 1;
            continue;
        }
        cur += ch;
        i += 1;
    }
    if (cur.length) tokens.push(cur);
    for (const token of tokens) {
        if (BUILTIN_DANGEROUS_KEYS.has(token)) throw new ConfigError(`Unsafe config path token: ${String(token)}`, { code: "CONFIG_PATH_UNSAFE", stage: "path", path: String(expr) });
    }
    return tokens;
}

function pathTokens(expr) {
    const key = String(expr ?? "");
    const cached = PATH_TOKEN_CACHE.get(key);
    if (cached) return cached.slice();
    const tokens = parsePathTokens(key);
    PATH_TOKEN_CACHE.set(key, Object.freeze(tokens.slice()));
    return tokens;
}

function getAt(obj, tokensArr) {
    let cur = obj;
    for (let i = 0; i < tokensArr.length; i += 1) {
        if (cur === null || typeof cur !== "object") return undefined;
        const k = tokensArr[i];
        if (!Object.prototype.hasOwnProperty.call(cur, k)) return undefined;
        cur = cur[k];
    }
    return cur;
}

function hasAt(obj, tokensArr) {
    let cur = obj;
    for (let i = 0; i < tokensArr.length; i += 1) {
        if (cur === null || typeof cur !== "object") return false;
        const k = tokensArr[i];
        if (!Object.prototype.hasOwnProperty.call(cur, k)) return false;
        cur = cur[k];
    }
    return true;
}

function setAt(obj, tokensArr, value) {
    let cur = obj;
    for (let i = 0; i < tokensArr.length - 1; i += 1) {
        const k = tokensArr[i];
        if (BUILTIN_DANGEROUS_KEYS.has(k)) return;
        if (!Object.prototype.hasOwnProperty.call(cur, k) || typeof cur[k] !== "object" || cur[k] === null) {
            cur[k] = typeof tokensArr[i + 1] === "number" ? [] : {};
        }
        cur = cur[k];
    }
    const last = tokensArr[tokensArr.length - 1];
    if (!BUILTIN_DANGEROUS_KEYS.has(last)) cur[last] = value;
}

function deleteAt(obj, tokensArr) {
    if (!tokensArr.length) return false;
    let cur = obj;
    for (let i = 0; i < tokensArr.length - 1; i += 1) {
        const key = tokensArr[i];
        if (BUILTIN_DANGEROUS_KEYS.has(key) || !cur || typeof cur !== "object") return false;
        cur = cur[key];
    }
    if (!cur || typeof cur !== "object") return false;
    const last = tokensArr[tokensArr.length - 1];
    if (BUILTIN_DANGEROUS_KEYS.has(last)) return false;
    return delete cur[last];
}

function deepMerge(target, source, ctx, provenanceMap, basePath) {
    // ctx: { layer, file }
    // provenanceMap: Map<pathStr, Array<{layer, file}>>
    if (source === null || source === undefined) return target;
    if (Array.isArray(source)) {
        // Replace strategy for arrays (last writer wins)
        if (Array.isArray(target)) target.length = 0;
        else {
            // eslint-disable-next-line no-param-reassign
            target = [];
        }
        for (let i = 0; i < source.length; i += 1) {
            target[i] = safeClone(source[i]);
            const p = basePath ? `${basePath}[${i}]` : `[${i}]`;
            recordProvenance(provenanceMap, p, ctx);
        }
        return target;
    }
    if (isPlainObject(source)) {
        if (!isPlainObject(target)) {
            // eslint-disable-next-line no-param-reassign
            target = {};
        }
        for (const k of Object.keys(source)) {
            if (BUILTIN_DANGEROUS_KEYS.has(k)) continue;
            const p = basePath ? `${basePath}.${k}` : k;
            const sv = source[k];
            if (isPlainObject(sv)) {
                target[k] = deepMerge(target[k], sv, ctx, provenanceMap, p);
            } else if (Array.isArray(sv)) {
                target[k] = deepMerge(target[k], sv, ctx, provenanceMap, p);
            } else {
                target[k] = sv;
                recordProvenance(provenanceMap, p, ctx);
            }
        }
        return target;
    }
    // primitive replace (base path is whole value)
    recordProvenance(provenanceMap, basePath || "", ctx);
    // eslint-disable-next-line no-param-reassign
    target = source;
    return target;
}

function recordProvenance(map, pathStr, ctx) {
    if (!pathStr) return;
    let arr = map.get(pathStr);
    if (arr === undefined) {
        arr = [];
        map.set(pathStr, arr);
    }
    arr.push({ layer: ctx.layer, file: ctx.file });
}

/**
 * Interpolation of ${env:VAR}, ${ref:path}, ${file:absOrRel}, ${eval:expr}
 * Cycle detection for ${ref:}
 */
async function compileInterpolations(tree, options, getRefFn, provenanceMap, basePath, refStack) {
    if (refStack === undefined) refStack = [];
    if (Array.isArray(tree)) {
        for (let i = 0; i < tree.length; i += 1) {
            const p = basePath ? `${basePath}[${i}]` : `[${i}]`;
            tree[i] = await compileInterpolations(tree[i], options, getRefFn, provenanceMap, p, refStack);
        }
        return tree;
    }
    if (isPlainObject(tree)) {
        const keys = Object.keys(tree);
        for (const k of keys) {
            const p = basePath ? `${basePath}.${k}` : k;
            tree[k] = await compileInterpolations(tree[k], options, getRefFn, provenanceMap, p, refStack);
        }
        return tree;
    }
    if (typeof tree === "string") {
        const re = /\$\{(env|ref|file|eval):([^}]+)\}/g;
        let m;
        let lastIndex = 0;
        let pieces = [];
        while ((m = re.exec(tree)) !== null) {
            pieces.push(tree.slice(lastIndex, m.index));
            const kind = m[1];
            const inner = m[2].trim();
            if (kind === "env") {
                pieces.push(process.env[inner] !== undefined ? String(process.env[inner]) : "");
            } else if (kind === "ref") {
                const tokensArr = pathTokens(inner);
                const refPath = tokensArr.join(".");
                if (refStack.includes(refPath)) {
                    // cycle detected
                    if (options.strict === true) {
                        throw new Error(`Interpolation cycle detected at ${basePath} -> ${refPath}`);
                    } else {
                        pieces.push("");
                    }
                } else {
                    refStack.push(refPath);
                    const refVal = getRefFn(tokensArr);
                    refStack.pop();
                    pieces.push(refVal === undefined || refVal === null ? "" : String(refVal));
                }
            } else if (kind === "file") {
                let pth = path.isAbsolute(inner) ? path.resolve(inner) : path.resolve(options.cwd, inner);
                if (options.interpolationFileRootOnly === true) {
                    const relative = path.relative(options.cwd, pth);
                    if (relative.startsWith("..") || path.isAbsolute(relative)) {
                        throw new ConfigError(`File interpolation escapes config root: ${inner}`, { code: "CONFIG_FILE_INTERPOLATION_OUTSIDE_ROOT", stage: "compile", path: basePath, source: pth });
                    }
                }
                const info = await fsp.stat(pth);
                if (info.size > options.maxFileBytes) throw new ConfigError(`Interpolated file exceeds ${options.maxFileBytes} bytes`, { code: "CONFIG_FILE_INTERPOLATION_TOO_LARGE", stage: "compile", path: basePath, source: pth });
                const buf = await fsp.readFile(pth, { encoding: options.fileEncoding || "utf8" });
                pieces.push(String(buf));
                recordProvenance(provenanceMap, basePath, { layer: "compile:file", file: pth });
            } else if (kind === "eval") {
                if (options.enableEval !== true) {
                    if (options.strict === true) {
                        throw new Error(`Eval interpolation disabled: ${basePath}`);
                    } else {
                        pieces.push("");
                    }
                } else {
                    const sandbox = vm.createContext({
                        env: Object.freeze(Object.assign({}, process.env)),
                        cwd: options.cwd,
                        now: () => Date.now(),
                    });
                    const script = new vm.Script(`(function(){ return (${inner}); })()`, { filename: "rawnode-config-eval.js" });
                    const res = script.runInContext(sandbox, { timeout: options.evalTimeoutMs || 50 });
                    pieces.push(String(res));
                    recordProvenance(provenanceMap, basePath, { layer: "compile:eval", file: "vm" });
                }
            }
            lastIndex = re.lastIndex;
        }
        if (pieces.length === 0) return tree;
        pieces.push(tree.slice(lastIndex));
        return pieces.join("");
    }
    return tree;
}

function collectAllPaths(obj, base = "", out = []) {
    if (Array.isArray(obj)) {
        for (let i = 0; i < obj.length; i += 1) {
            const p = base ? `${base}[${i}]` : `[${i}]`;
            if (!isPrimitive(obj[i])) collectAllPaths(obj[i], p, out);
            else out.push(p);
        }
    } else if (isPlainObject(obj)) {
        for (const k of Object.keys(obj)) {
            const p = base ? `${base}.${k}` : k;
            if (!isPrimitive(obj[k])) collectAllPaths(obj[k], p, out);
            else out.push(p);
        }
    }
    return out;
}

function applyTransforms(snapshot, transforms, provenanceMap, options = {}) {
    if (!Array.isArray(transforms) || transforms.length === 0) return snapshot;
    const paths = collectAllPaths(snapshot);
    for (const p of paths) {
        const tokensArr = pathTokens(p);
        const val = getAt(snapshot, tokensArr);
        let newVal = val;
        for (const transform of transforms) {
            try {
                newVal = transform(newVal, { path: p, snapshot, options });
            } catch (error) {
                if (options.compatibility?.transformErrorPolicy === "reject") {
                    throw new ConfigError(`Config transform failed at ${p}`, { code: "CONFIG_TRANSFORM_FAILED", stage: "transform", path: p, cause: error });
                }
                try { options.onDiagnostic?.({ level: "warning", code: "CONFIG_TRANSFORM_FAILED", path: p, message: error.message }); } catch {}
            }
        }
        if (!Object.is(newVal, val)) {
            setAt(snapshot, tokensArr, newVal);
            recordProvenance(provenanceMap, p, { layer: "transform", file: "(transform)" });
        }
    }
    return snapshot;
}

function diffObjects(a, b, base = "", out = {}) {
    if (a === b) return out;
    const aIsObj = a && typeof a === "object";
    const bIsObj = b && typeof b === "object";
    if (!aIsObj || !bIsObj) {
        out[base || "(root)"] = { from: a, to: b };
        return out;
    }
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
        const p = base ? `${base}.${k}` : k;
        if (!Object.prototype.hasOwnProperty.call(a, k)) {
            out[p] = { from: undefined, to: b[k] };
        } else if (!Object.prototype.hasOwnProperty.call(b, k)) {
            out[p] = { from: a[k], to: undefined };
        } else {
            const av = a[k];
            const bv = b[k];
            if (av === bv) continue;
            const avObj = av && typeof av === "object";
            const bvObj = bv && typeof bv === "object";
            if (avObj && bvObj) diffObjects(av, bv, p, out);
            else out[p] = { from: av, to: bv };
        }
    }
    return out;
}

async function loadJSONC(filepath) {
    const raw = await fsp.readFile(filepath, "utf8");
    try {
        return parseJSONC(raw);
    } catch (e) {
        const err = new Error(`Failed to parse JSONC: ${filepath}\n${e.message}`);
        err.cause = e;
        throw err;
    }
}

const CONFIG_ESM_IMPORTS_IN_FLIGHT = new Map();

async function importESMConfigModule(importUrl) {
    let pending = CONFIG_ESM_IMPORTS_IN_FLIGHT.get(importUrl);

    if (!pending) {
        pending = import(importUrl);
        CONFIG_ESM_IMPORTS_IN_FLIGHT.set(importUrl, pending);
    }

    try {
        return await pending;
    } finally {
        if (CONFIG_ESM_IMPORTS_IN_FLIGHT.get(importUrl) === pending) {
            CONFIG_ESM_IMPORTS_IN_FLIGHT.delete(importUrl);
        }
    }
}

async function loadJSModule(filepath, ctx) {
    const ext = path.extname(filepath).toLowerCase();
    const supported = ext === ".js" || ext === ".mjs" || ext === ".cjs";

    if (!supported) {
        throw new ConfigError(`Unsupported JavaScript config extension: ${filepath}`, {
            code: "CONFIG_MODULE_EXTENSION_UNSUPPORTED",
            stage: "load",
            source: filepath,
            details: { extension: ext || "(none)" },
        });
    }

    let mod;

    try {
        if (ext === ".cjs") {
            // CommonJS is explicit. Never infer it from a failed ESM import.
            const require = createRequire(import.meta.url);
            mod = require(filepath);
        } else {
            // In a type=module application, .js and .mjs are ESM-only.
            // The mtime query keeps watch/reload cache busting deterministic.
            const revision = await statMtimeMs(filepath);
            const importUrl = `${pathToFileURL(filepath).href}?rawnode_config_revision=${encodeURIComponent(String(revision))}`;
            mod = await importESMConfigModule(importUrl);
        }
    } catch (cause) {
        throw new ConfigError(`Failed to load config module: ${filepath}`, {
            code: "CONFIG_MODULE_LOAD_FAILED",
            stage: "load",
            source: filepath,
            cause,
            recoverable: true,
            hint: ext === ".cjs"
                ? "Ensure the .cjs file exports a plain object or producer function."
                : "Ensure .js/.mjs config files are valid ESM. RawNode will not require() them as CommonJS.",
            details: {
                extension: ext,
                loader: ext === ".cjs" ? "require" : "import",
                causeCode: cause?.code || null,
            },
        });
    }

    const exportVal = mod && mod.default !== undefined ? mod.default : mod;

    if (typeof exportVal === "function") {
        const out = await Promise.resolve(exportVal({
            env: Object.freeze({ ...process.env }),
            cwd: ctx.cwd,
        }));

        if (!isPlainObject(out)) {
            throw new ConfigError(`Config producer function did not return object: ${filepath}`, {
                code: "CONFIG_PRODUCER_INVALID_RESULT",
                stage: "load",
                source: filepath,
            });
        }

        return out;
    }

    if (!isPlainObject(exportVal)) {
        throw new ConfigError(`JS config must export object or (ctx)=>object: ${filepath}`, {
            code: "CONFIG_MODULE_INVALID_EXPORT",
            stage: "load",
            source: filepath,
        });
    }

    return exportVal;
}

async function readDirFilesSafe(dir) {
    try {
        const entries = await fsp.readdir(dir, { withFileTypes: true });
        entries.sort((a, b) => a.name.localeCompare(b.name));
        return entries.map((d) => ({ name: d.name, isFile: d.isFile(), isDir: d.isDirectory() }));
    } catch {
        return [];
    }
}

function isSupportedBaseExt(name) {
    const ext = path.extname(name).toLowerCase();
    return ext === ".json" || ext === ".js" || ext === ".cjs" || ext === ".mjs";
}

async function statMtimeMs(p) {
    try {
        const st = await fsp.stat(p);
        return st.mtimeMs;
    } catch {
        return 0;
    }
}

function parseDotEnv(content) {
    // Minimal .env parser (no external deps)
    const lines = content.split(/\r?\n/);
    const out = {};
    for (let line of lines) {
        line = line.trim();
        if (!line || line.startsWith("#")) continue;
        if (line.startsWith("export ")) line = line.slice(7);
        const eq = line.indexOf("=");
        if (eq === -1) continue;
        const key = line.slice(0, eq).trim();
        let val = line.slice(eq + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1);
        }
        out[key] = val;
    }
    return out;
}

function resolveConfigDirectory(cwd, directory) {
    return path.isAbsolute(String(directory || ""))
        ? path.normalize(String(directory))
        : path.join(cwd, String(directory || ""));
}

async function loadDotEnvFiles(cwd, dirs, options = {}) {
    const profile = options.compatibility || resolveCompatibilityProfile(options.profile);
    if (profile.loadRootEnv === true || Array.isArray(options.envFiles)) {
        const files = [];
        if (profile.loadRootEnv === true) {
            files.push(path.join(cwd, ".env"));
            if (options.env) files.push(path.join(cwd, `.env.${options.env}`));
            if (options.env) files.push(path.join(cwd, `.env.${options.env}.local`));
            files.push(path.join(cwd, ".env.local"));
        }
        for (const d of dirs) files.push(path.join(resolveConfigDirectory(cwd, d), ".env"));
        for (const file of options.envFiles || []) files.push(path.isAbsolute(file) ? file : path.join(cwd, file));
        const result = await loadEnvironmentFiles(Array.from(new Set(files)), {
            interpolate: profile.envInterpolation === true,
            duplicatePolicy: profile.envDuplicatePolicy,
            override: options.envOverride === true,
            apply: true,
        });
        return result;
    }

    const envs = {};
    for (const d of dirs) {
        const p = path.join(resolveConfigDirectory(cwd, d), ".env");
        try {
            const txt = await fsp.readFile(p, "utf8");
            const kv = parseDotEnv(txt);
            Object.assign(envs, kv);
        } catch {}
    }
    for (const [k, v] of Object.entries(envs)) if (process.env[k] === undefined) process.env[k] = v;
    return { parsed: envs, diagnostics: [], loadedFiles: [], missingFiles: [] };
}

function overlayEnvToTree(target, { prefix = "", delim = "__" } = {}, layerCtx, provenanceMap) {
    const keys = Object.keys(process.env);
    for (const k of keys) {
        if (prefix && !k.startsWith(prefix)) continue;
        const rawKey = prefix ? k.slice(prefix.length) : k;
        const pathStr = rawKey
            .split(delim)
            .map((seg) => seg.toLowerCase())
            .join(".");
        if (!pathStr) continue;
        const tokensArr = pathTokens(pathStr);
        let v = process.env[k];
        // simple coercions
        if (v === "true") v = true;
        else if (v === "false") v = false;
        else if (v === "null") v = null;
        else if (v !== "" && !Number.isNaN(Number(v))) v = Number(v);
        setAt(target, tokensArr, v);
        recordProvenance(provenanceMap, tokensArr.join("."), layerCtx);
    }
    return target;
}

function aes256gcmEncrypt(plaintext, keyBuf, aadStr = "rawnode-config") {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", keyBuf, iv);
    cipher.setAAD(Buffer.from(aadStr, "utf8"));
    const enc = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, enc]).toString("base64");
}

function aes256gcmDecrypt(b64, keyBuf, aadStr = "rawnode-config") {
    const raw = Buffer.from(b64, "base64");
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const enc = raw.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", keyBuf, iv);
    decipher.setAAD(Buffer.from(aadStr, "utf8"));
    decipher.setAuthTag(tag);
    const dec = Buffer.concat([decipher.update(enc), decipher.final()]);
    return dec;
}

function sizeOfObjectRough(obj) {
    // rough heuristic for worker decision
    try {
        return Buffer.byteLength(JSON.stringify(obj));
    } catch {
        return 0;
    }
}

/** ------------------------------------------------------------------------
 * Schema validation (minimal) + optional worker offload
 * ---------------------------------------------------------------------- */

function validateSnapshotAgainstSchema(snapshot, schema, strictMode) {
    const errors = [];
    function typeOf(val) {
        if (val === null) return "null";
        if (Array.isArray(val)) return "array";
        return typeof val;
    }
    function validateNode(node, sch, base) {
        if (!sch || typeof sch !== "object") return;
        if (sch.type) {
            const t = typeOf(node);
            const exp = Array.isArray(sch.type) ? sch.type : [sch.type];
            if (!exp.includes(t)) {
                errors.push({ path: base, message: `Expected type ${exp.join("|")}, got ${t}` });
                if (sch.default !== undefined && node === undefined) node = sch.default; // eslint-disable-line no-param-reassign
            }
        }
        if (sch.enum && !sch.enum.includes(node)) {
            errors.push({ path: base, message: `Value not in enum` });
        }
        if (sch.minimum !== undefined && typeof node === "number" && node < sch.minimum) {
            errors.push({ path: base, message: `Number < minimum ${sch.minimum}` });
        }
        if (sch.maximum !== undefined && typeof node === "number" && node > sch.maximum) {
            errors.push({ path: base, message: `Number > maximum ${sch.maximum}` });
        }
        if (sch.pattern && typeof node === "string") {
            const re = new RegExp(sch.pattern);
            if (!re.test(node)) errors.push({ path: base, message: `String does not match pattern` });
        }
        if (sch.properties && isPlainObject(node)) {
            const props = sch.properties;
            for (const k of Object.keys(props)) {
                const p = base ? `${base}.${k}` : k;
                validateNode(node[k], props[k], p);
                if (node[k] === undefined && props[k] && Object.prototype.hasOwnProperty.call(props[k], "default")) {
                    node[k] = props[k].default; // eslint-disable-line no-param-reassign
                }
            }
            if (Array.isArray(sch.required)) {
                for (const r of sch.required) {
                    if (node[r] === undefined) errors.push({ path: base ? `${base}.${r}` : r, message: "Required property missing" });
                }
            }
        }
        if (sch.items && Array.isArray(node)) {
            for (let i = 0; i < node.length; i += 1) {
                validateNode(node[i], sch.items, `${base}[${i}]`);
            }
        }
    }
    validateNode(snapshot, schema, "");
    const ok = errors.length === 0;
    if (!ok && strictMode === true) {
        const e = new Error("Configuration schema validation failed");
        e.errors = errors;
        throw e;
    }
    return { ok, errors };
}

async function validateMaybeInWorker(snapshot, schema, strictMode, pool, options = {}) {
    const validationOptions = {
        coerce: options.coerceSchemaValues !== false,
        unknownKeys: options.unknownKeys || "preserve",
        maxErrors: options.maxValidationErrors || 250,
        timeoutMs: options.validationTimeoutMs,
    };
    const payloadSize = sizeOfObjectRough({ snapshot, schema });
    const heavy = payloadSize > (options.workerValidationThresholdBytes || 512 * 1024);
    let result;
    if (heavy && options.workerValidation !== false && pool && !schemaContainsFunctions(schema)) {
        result = await pool.validate(snapshot, schema, validationOptions);
    } else {
        result = validateSchemaSnapshot(snapshot, schema, validationOptions);
    }
    if (!result.ok && strictMode === true) {
        throw new ConfigValidationError("Configuration schema validation failed", { errors: result.errors, details: { warnings: result.warnings } });
    }
    return result;
}

function parseDurationMs(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value !== "string") return undefined;
    const match = value.trim().toLowerCase().match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d|w)?$/);
    if (!match) return undefined;
    const factor = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000 }[match[2] || "ms"];
    return Math.trunc(Number(match[1]) * factor);
}

function parseByteSize(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value !== "string") return undefined;
    const match = value.trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib|tb|tib)?$/);
    if (!match) return undefined;
    const factor = { b: 1, kb: 1024, kib: 1024, mb: 1048576, mib: 1048576, gb: 1073741824, gib: 1073741824, tb: 1099511627776, tib: 1099511627776 }[match[2] || "b"];
    return Math.trunc(Number(match[1]) * factor);
}

function subscriptionMatches(subscriptionPath, changedPath, deep = true) {
    if (!subscriptionPath || subscriptionPath === "*") return true;
    if (subscriptionPath === changedPath) return true;
    return deep === true && (changedPath.startsWith(subscriptionPath + ".") || changedPath.startsWith(subscriptionPath + "["));
}

function assertConfigLimits(snapshot, options = {}) {
    const maxDepth = Math.max(1, Number(options.maxConfigDepth) || 128);
    const maxKeys = Math.max(1, Number(options.maxConfigKeys) || 100000);
    const maxBytes = Math.max(1024, Number(options.maxConfigBytes) || 32 * 1024 * 1024);
    const bytes = sizeOfObjectRough(snapshot);
    if (bytes > maxBytes) throw new ConfigError(`Compiled configuration exceeds ${maxBytes} bytes`, { code: "CONFIG_LIMIT_BYTES", stage: "compile", details: { bytes, maxBytes } });
    const stack = [{ value: snapshot, depth: 0 }];
    const seen = new WeakSet();
    let keys = 0;
    while (stack.length) {
        const { value, depth } = stack.pop();
        if (!value || typeof value !== "object" || seen.has(value)) continue;
        seen.add(value);
        if (depth > maxDepth) throw new ConfigError(`Compiled configuration exceeds depth ${maxDepth}`, { code: "CONFIG_LIMIT_DEPTH", stage: "compile", details: { maxDepth } });
        for (const key of Object.keys(value)) {
            keys += 1;
            if (keys > maxKeys) throw new ConfigError(`Compiled configuration exceeds ${maxKeys} keys`, { code: "CONFIG_LIMIT_KEYS", stage: "compile", details: { keys, maxKeys } });
            const child = value[key];
            if (child && typeof child === "object") stack.push({ value: child, depth: depth + 1 });
        }
    }
    return { bytes, keys };
}

function awaitWithTimeout(value, timeoutMs, label = "configuration hook") {
    if (!(timeoutMs > 0)) return Promise.resolve(value);
    return new Promise((resolvePromise, rejectPromise) => {
        const timer = setTimeout(() => {
            rejectPromise(new ConfigError(`${label} exceeded ${timeoutMs}ms`, {
                code: "CONFIG_HOOK_TIMEOUT",
                stage: "hook",
                recoverable: true,
            }));
        }, timeoutMs);
        timer.unref?.();
        Promise.resolve(value).then(resolvePromise, rejectPromise).finally(() => clearTimeout(timer));
    });
}

/** ------------------------------------------------------------------------
 * ConfigService
 * ---------------------------------------------------------------------- */

class ConfigService extends EventEmitter {
    constructor() {
        super();
        this.loaded = false;
        this.options = undefined;
        this.snapshotRef = Object.freeze({});
        this.provenanceMap = new Map();
        this.errorsList = [];
        this.warningsList = [];
        this.frozen = false;
        this.watchers = new Map();
        this.runtimeOverrides = {};
        this.plugins = new Map();
        this.layerOrder = ["defaults", "base", "env", "envvars", "secrets", "local", "runtime"];
        this.lifecycleController = new LifecycleController();
        this._namespaceCache = new BoundedLRU(256);
        this._subscriptions = new Map();
        this._watchDebounceTimer = null;
        this._validationPool = new SchemaValidationPool({ size: 1, maxQueued: 128 });
        this.pluginManager = new PluginManager(this, { duplicate: "replace" });
        this.secretManager = new SecretManager({ onEvent: (type, payload) => this.emit(`config:secret:${type}`, payload) });
        this.schemaRegistry = new SchemaRegistry();
        this._schemaSensitivePaths = new Set();
        this._schemaMutablePaths = new Set();
        this._pluginInstallPromises = new Set();
        this._lastKnownGoodStore = null;
        this._lastKnownGoodMeta = null;
        this._lastPublishMeta = null;
        this._closed = false;
    }

    boot(opts = {}) {
        return this.lifecycleController.singleFlight("boot", async () => {
            if (this.loaded === true) return this;
            if (this._closed) throw new ConfigError("Config service is closed", { code: "CONFIG_SERVICE_CLOSED", stage: "boot" });
            this.options = this._normalizeOptions(opts);
            this.configureEnterpriseRuntime?.(this.options);
            this.pluginManager.configure({
                duplicate: this.options.compatibility.pluginDuplicatePolicy,
                errorPolicy: this.options.compatibility.hookErrorPolicy,
                timeoutMs: this.options.hookTimeoutMs,
            });
            this.schemaRegistry.options.unknownKeys = this.options.unknownKeys;
            this._namespaceCache = new BoundedLRU(this.options.compatibility.namespaceCacheMax);
            this._validationPool.options.size = this.options.validationWorkers;
            this._validationPool.options.maxQueued = this.options.validationMaxQueued;
            this._validationPool.options.timeoutMs = this.options.validationTimeoutMs;
            this.lifecycleController.transition("booting", { force: true });
            const generation = this.lifecycleController.nextGeneration();
            const startedAt = performance.now();

            try {
                await loadDotEnvFiles(this.options.cwd, this.options.dirs, this.options);
                const candidate = await this._buildCandidate("boot");
                if (!this.lifecycleController.isCurrent(generation)) return this;
                this._publish(candidate.snapshot, { source: "boot", actor: "system" });
                this.loaded = true;
                if (this._pluginInstallPromises.size) await Promise.allSettled(Array.from(this._pluginInstallPromises));
                await this.pluginManager.startAll({ service: this, kernel: this });
                if (this.options.watch === true) await this._setupWatchers(candidate.filesTouched);
                await this._persistLastKnownGood("boot");
                this.lifecycleController.transition("ready", { force: true });
                if (this.options.logPerformance === true) process.stdout.write(`[rawnode-config] boot in ${(performance.now() - startedAt).toFixed(1)} ms${os.EOL}`);
                return this;
            } catch (error) {
                this.lifecycleController.lastError = { code: error.code || "CONFIG_BOOT_FAILED", message: error.message, at: new Date().toISOString() };
                const recovered = await this._recoverLastKnownGood(error);
                if (recovered) {
                    this.loaded = true;
                    this.lifecycleController.transition("degraded", { force: true });
                    return this;
                }
                this.lifecycleController.transition("degraded", { force: true });
                this._emitError(error);
                throw error;
            }
        });
    }

    async _buildCandidate(reason = "reload") {
        await this._runHook("beforeDiscover", { options: this.options, reason });
        const discovered = await this._discoverAll();
        await this._runHook("afterDiscover", { options: this.options, files: discovered, reason });
        const { tree, filesTouched } = await this._loadAndMerge(discovered);
        let compiled = await this._compile(tree);
        compiled = applyTransforms(compiled, this.options.transforms, this.provenanceMap, this.options);
        if (this.options.envOverlay === true) {
            overlayEnvToTree(compiled, { prefix: this.options.envOverlayPrefix, delim: this.options.envOverlayDelim }, { layer: "envvars", file: "(process.env)" }, this.provenanceMap);
        }

        let validation = { ok: true, errors: [], warnings: [], normalized: compiled };
        if (this.options.schema) {
            validation = await validateMaybeInWorker(compiled, this.options.schema, this.options.strict, this._validationPool, this.options);
            this.errorsList = validation.errors || [];
            this.warningsList = validation.warnings || [];
            if (validation.normalized && typeof validation.normalized === "object") compiled = validation.normalized;
        } else {
            this.errorsList = [];
            this.warningsList = [];
        }
        if (this.schemaRegistry.entries().length) {
            const registryValidation = await this.schemaRegistry.validate(compiled, {
                unknownKeys: this.options.unknownKeys,
                maxErrors: this.options.maxValidationErrors,
                context: { environment: this.options.env, reason, service: this },
                throw: false,
            });
            validation = {
                ok: validation.ok && registryValidation.ok,
                errors: [...(validation.errors || []), ...registryValidation.errors],
                warnings: [...(validation.warnings || []), ...registryValidation.warnings],
                normalized: registryValidation.normalized,
                migrations: registryValidation.migrations,
                sensitivePaths: registryValidation.sensitivePaths,
                mutablePaths: registryValidation.mutablePaths,
            };
            this.errorsList = validation.errors;
            this.warningsList = validation.warnings;
            compiled = registryValidation.normalized;
            for (const pathValue of registryValidation.sensitivePaths || []) this._schemaSensitivePaths.add(pathValue);
            for (const pathValue of registryValidation.mutablePaths || []) this._schemaMutablePaths.add(pathValue);
            this.options.redactPaths = Array.from(new Set([...this.options.redactPaths, ...this._schemaSensitivePaths]));
            if (!validation.ok && this.options.strict === true) {
                throw new ConfigValidationError("Configuration schema registry validation failed", { errors: validation.errors });
            }
        }
        if (this.options.resolveSecretsOnBoot === true) compiled = await this.secretManager.resolveTree(compiled, { reason });
        assertConfigLimits(compiled, this.options);
        await this._runHook("afterCompile", { snapshot: compiled, validation, reason });
        return { snapshot: compiled, filesTouched, validation, discovered };
    }

    async _persistLastKnownGood(source) {
        if (!this._lastKnownGoodStore || this.options.lastKnownGood.enabled !== true) return null;
        try {
            this._lastKnownGoodMeta = await this._lastKnownGoodStore.save(this.snapshotRef, { environment: this.options.env, source, version: this.version?.() });
            return this._lastKnownGoodMeta;
        } catch (error) {
            this._emitError(new ConfigError("Could not persist last-known-good configuration", { code: "CONFIG_LKG_SAVE_FAILED", stage: "recovery", cause: error, recoverable: true }));
            return null;
        }
    }

    async _recoverLastKnownGood(cause) {
        if (!this._lastKnownGoodStore || this.options?.lastKnownGood?.enabled !== true) return false;
        try {
            const recovered = await this._lastKnownGoodStore.load();
            if (!recovered) return false;
            this._publish(recovered.snapshot, { source: "last-known-good", actor: "recovery" });
            this._lastKnownGoodMeta = { ...recovered.metadata, recoveredBecause: cause?.code || cause?.message };
            this.emit("config:recovered", safeClone(this._lastKnownGoodMeta));
            return true;
        } catch (error) {
            this._emitError(error);
            return false;
        }
    }

    lastKnownGood() { return this._lastKnownGoodMeta ? safeClone(this._lastKnownGoodMeta) : null; }
    lifecycle() { return this.lifecycleController.snapshot(); }

    // Namespace accessor: config('db') → cached fluent view.
    namespace(ns) {
        const namespace = String(ns || "");
        const cached = this._namespaceCache.get(namespace);
        if (cached) return cached;
        const baseTokens = pathTokens(namespace);
        const svc = this;
        const view = Object.freeze({
            get(key, def) {
                const tokensArr = key ? baseTokens.concat(pathTokens(key)) : baseTokens.slice();
                return svc.getByTokens(tokensArr, def);
            },
            require(key) {
                const tokensArr = key ? baseTokens.concat(pathTokens(key)) : baseTokens.slice();
                const value = svc.getByTokens(tokensArr, undefined);
                if (value === undefined) throw new ConfigError(`Missing config key: ${tokensArr.join(".")}`, { code: "CONFIG_KEY_MISSING", stage: "read", path: tokensArr.join(".") });
                return value;
            },
            has(key) {
                const tokensArr = key ? baseTokens.concat(pathTokens(key)) : baseTokens.slice();
                return svc.hasByTokens(tokensArr);
            },
            keys() {
                const node = getAt(svc.snapshotRef, baseTokens);
                return node && typeof node === "object" ? Object.keys(node) : [];
            },
            entries() {
                const node = getAt(svc.snapshotRef, baseTokens);
                return node && typeof node === "object" ? Object.entries(node) : [];
            },
            snapshot() {
                const node = getAt(svc.snapshotRef, baseTokens);
                return safeClone(node);
            },
            subscribe(listener, options) { return svc.subscribe(namespace, listener, options); },
        });
        this._namespaceCache.set(namespace, view);
        return view;
    }

    // Callable shortcut: config('db') or config.get('a.b')
    call(ns) {
        return this.namespace(ns);
    }

    get(key, def) {
        if (this.loaded === false) {
            if (this.options && this.options.strict === true) {
                throw new Error("Config not booted yet");
            }
            return def;
        }
        const tokensArr = pathTokens(key);
        const v = getAt(this.snapshotRef, tokensArr);
        if (v === undefined) {
            if (this.options.strict === true && def === undefined) {
                const err = new Error(`Missing config key: ${key}`);
                this._emitError(err);
                throw err;
            }
            return def;
        }
        return v;
    }

    require(key) {
        const value = this.get(key, undefined);
        if (value === undefined) throw new ConfigError(`Missing config key: ${key}`, { code: "CONFIG_KEY_MISSING", stage: "read", path: String(key) });
        return value;
    }

    getByTokens(tokensArr, def) {
        const v = getAt(this.snapshotRef, tokensArr);
        if (v === undefined) {
            if (this.options?.strict === true && def === undefined) {
                const err = new ConfigError(`Missing config key: ${tokensArr.join(".")}`, { code: "CONFIG_KEY_MISSING", stage: "read", path: tokensArr.join(".") });
                this._emitError(err);
                throw err;
            }
            return def;
        }
        return v;
    }

    hasByTokens(tokensArr) {
        if (this.loaded === false) return false;
        return hasAt(this.snapshotRef, tokensArr);
    }

    has(key) {
        if (this.loaded === false) return false;
        return hasAt(this.snapshotRef, pathTokens(key));
    }

    keys(ns) {
        const base = ns ? this.namespace(ns).snapshot() : this.snapshot();
        if (!base || typeof base !== "object") return [];
        return Object.keys(base);
    }

    entries(ns) {
        const base = ns ? this.namespace(ns).snapshot() : this.snapshot();
        if (!base || typeof base !== "object") return [];
        return Object.entries(base);
    }

    snapshot() {
        return safeClone(this.snapshotRef);
    }

    toJSON(redacted = true) {
        return redacted ? redactClone(this.snapshotRef, this.options.redactPaths) : safeClone(this.snapshotRef);
    }

    // Typed getters (with optional coercions)
    getNumber(key) {
        const v = this.get(key);
        if (typeof v === "number") return v;
        if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) return Number(v);
        if (this.options.strict === true) throw new Error(`Expected number at ${key}`);
        return undefined;
    }

    getBoolean(key) {
        const v = this.get(key);
        if (typeof v === "boolean") return v;
        if (typeof v === "string") {
            if (v === "true") return true;
            if (v === "false") return false;
        }
        if (this.options.strict === true) throw new Error(`Expected boolean at ${key}`);
        return undefined;
    }

    getArray(key) {
        const v = this.get(key);
        if (Array.isArray(v)) return v;
        if (this.options.strict === true) throw new Error(`Expected array at ${key}`);
        return undefined;
    }

    getEnum(key, allowed) {
        const v = this.get(key);
        if (allowed.includes(v)) return v;
        if (this.options.strict === true) throw new ConfigError(`Expected one of ${allowed.join(", ")} at ${key}`, { code: "CONFIG_TYPE_ENUM", stage: "read", path: key });
        return undefined;
    }

    getString(key, def) {
        const value = this.get(key, def);
        if (value === undefined) return def;
        if (typeof value === "string") return value;
        if (this.options.strict === true) throw new ConfigError(`Expected string at ${key}`, { code: "CONFIG_TYPE_STRING", stage: "read", path: key });
        return String(value);
    }

    getInteger(key) {
        const value = this.getNumber(key);
        if (Number.isInteger(value)) return value;
        if (this.options.strict === true) throw new ConfigError(`Expected integer at ${key}`, { code: "CONFIG_TYPE_INTEGER", stage: "read", path: key });
        return undefined;
    }

    getDuration(key) {
        const value = parseDurationMs(this.get(key));
        if (value !== undefined) return value;
        if (this.options.strict === true) throw new ConfigError(`Expected duration at ${key}`, { code: "CONFIG_TYPE_DURATION", stage: "read", path: key });
        return undefined;
    }

    getBytes(key) {
        const value = parseByteSize(this.get(key));
        if (value !== undefined) return value;
        if (this.options.strict === true) throw new ConfigError(`Expected byte size at ${key}`, { code: "CONFIG_TYPE_BYTES", stage: "read", path: key });
        return undefined;
    }

    getURL(key) {
        const value = this.get(key);
        if (value instanceof URL) return value;
        try { return new URL(String(value)); }
        catch {
            if (this.options.strict === true) throw new ConfigError(`Expected URL at ${key}`, { code: "CONFIG_TYPE_URL", stage: "read", path: key });
            return undefined;
        }
    }

    select(paths) {
        const output = Object.create(null);
        for (const key of Array.isArray(paths) ? paths : [paths]) output[key] = this.get(key);
        return output;
    }

    subscribe(pathOrListener, listenerOrOptions, maybeOptions = {}) {
        const path = typeof pathOrListener === "function" ? "*" : String(pathOrListener || "*");
        const listener = typeof pathOrListener === "function" ? pathOrListener : listenerOrOptions;
        const options = typeof pathOrListener === "function" ? (listenerOrOptions || {}) : maybeOptions;
        if (typeof listener !== "function") throw new TypeError("config.subscribe(path, listener) requires a listener");
        const record = { listener, deep: options.deep !== false };
        let set = this._subscriptions.get(path);
        if (!set) { set = new Set(); this._subscriptions.set(path, set); }
        set.add(record);
        if (options.immediate === true) listener(this.get(path === "*" ? "" : path), { path, immediate: true, snapshot: this.snapshot() });
        return () => {
            set.delete(record);
            if (!set.size) this._subscriptions.delete(path);
        };
    }

    _notifySubscribers(before, after, diff) {
        if (!this._subscriptions.size) return;
        const changedPaths = Object.keys(diff || {});
        for (const [subscriptionPath, listeners] of this._subscriptions) {
            const matched = changedPaths.filter((path) => subscriptionMatches(subscriptionPath, path, Array.from(listeners)[0]?.deep !== false));
            if (!matched.length && subscriptionPath !== "*") continue;
            const value = subscriptionPath === "*" ? safeClone(after) : getAt(after, pathTokens(subscriptionPath));
            const previous = subscriptionPath === "*" ? safeClone(before) : getAt(before, pathTokens(subscriptionPath));
            for (const record of listeners) {
                if (subscriptionPath !== "*" && !matched.some((path) => subscriptionMatches(subscriptionPath, path, record.deep))) continue;
                try { record.listener(value, { path: subscriptionPath, previous, changedPaths: matched, diff }); }
                catch (error) { this._emitError(error); }
            }
        }
    }

    publicSurface() { return describePublicSurface(this); }

    explain(key) {
        const pathStr = pathTokens(key).join(".");
        const sources = this.provenanceMap.get(pathStr) || [];
        const finalValue = this.get(key);
        const redacted = shouldRedact(pathStr, this.options.redactPaths) ? redactValue(finalValue) : finalValue;
        return {
            path: pathStr,
            finalValue: redacted,
            sources: sources.slice(), // [{layer,file},...]
            layerOrder: this.layerOrder.slice(),
            notes: shouldRedact(pathStr, this.options.redactPaths) ? "value redacted" : undefined,
        };
    }

    errors() {
        return this.errorsList.slice();
    }

    warnings() {
        return this.warningsList.slice();
    }

    defineSchema(namespace, schema, options = {}) {
        this.schemaRegistry.define(namespace, schema, { unknownKeys: this.options?.unknownKeys || "preserve", ...options });
        return this;
    }

    registerSchema(namespace, schema, options = {}) { return this.defineSchema(namespace, schema, options); }

    removeSchema(namespace) { return this.schemaRegistry.remove(namespace); }

    migrateSchema(fromVersion, toVersion, migration, options = {}) {
        this.schemaRegistry.migrate(fromVersion, toVersion, migration, options);
        return this;
    }

    schemaInfo() {
        return Object.freeze({
            currentVersion: this.schemaRegistry.currentVersion,
            schemas: Object.freeze(this.schemaRegistry.entries().map((entry) => Object.freeze({ namespace: entry.namespace, options: safeClone(entry.options) }))),
            sensitivePaths: Object.freeze(Array.from(this._schemaSensitivePaths)),
            mutablePaths: Object.freeze(Array.from(this._schemaMutablePaths)),
        });
    }

    async generateTypes(options = {}) {
        const declarations = generateTypeDeclarations(this.schemaRegistry, options);
        if (options.path) {
            const target = path.isAbsolute(options.path) ? options.path : path.join(this.options?.cwd || process.cwd(), options.path);
            await atomicWrite(target, Buffer.from(declarations, "utf8"), options.mode == null ? 0o644 : Number(options.mode));
            return { path: target, declarations };
        }
        return declarations;
    }

    async validate(strict = this.options && this.options.strict === true) {
        if (this.loaded === false) {
            if (strict === true) throw new ConfigError("Config not loaded; call boot() or loadSnapshot() first", { code: "CONFIG_NOT_LOADED", stage: "validate" });
            return { ok: true, errors: [], warnings: [], normalized: this.snapshot() };
        }

        let normalized = this.snapshotRef;
        const errors = [];
        const warnings = [];
        let rootResult = null;
        let registryResult = null;

        if (this.options?.schema) {
            rootResult = await validateMaybeInWorker(normalized, this.options.schema, false, this._validationPool, this.options);
            normalized = rootResult.normalized || normalized;
            errors.push(...(rootResult.errors || []));
            warnings.push(...(rootResult.warnings || []));
        }

        if (this.schemaRegistry.entries().length) {
            registryResult = await this.schemaRegistry.validate(normalized, {
                unknownKeys: this.options?.unknownKeys || "preserve",
                maxErrors: this.options?.maxValidationErrors || 250,
                context: { environment: this.options?.env, service: this },
                throw: false,
            });
            normalized = registryResult.normalized;
            errors.push(...registryResult.errors);
            warnings.push(...registryResult.warnings);
        }

        this.errorsList = errors;
        this.warningsList = warnings;
        const result = { ok: errors.length === 0, errors, warnings, normalized, root: rootResult, registry: registryResult };
        if (!result.ok && strict === true) throw new ConfigValidationError("Configuration schema validation failed", { errors });
        return result;
    }

    async validateCandidate(candidate, options = {}) {
        if (!isPlainObject(candidate)) {
            throw new ConfigValidationError("Config candidate must be a plain object", {
                code: "CONFIG_CANDIDATE_INVALID",
                stage: "validate",
                source: options.source || "candidate",
            });
        }
        let normalized = safeClone(candidate);
        assertConfigLimits(normalized, this.options || this._normalizeOptions({}));
        const errors = [];
        const warnings = [];

        if (this.options?.schema) {
            const rootResult = await validateMaybeInWorker(
                normalized,
                this.options.schema,
                false,
                this._validationPool,
                this.options,
            );
            normalized = rootResult.normalized || normalized;
            errors.push(...(rootResult.errors || []));
            warnings.push(...(rootResult.warnings || []));
        }

        if (this.schemaRegistry.entries().length) {
            const registryResult = await this.schemaRegistry.validate(normalized, {
                unknownKeys: this.options?.unknownKeys || "preserve",
                maxErrors: this.options?.maxValidationErrors || 250,
                context: { environment: this.options?.env, service: this, source: options.source || "candidate" },
                throw: false,
            });
            normalized = registryResult.normalized;
            errors.push(...registryResult.errors);
            warnings.push(...registryResult.warnings);
        }

        assertConfigLimits(normalized, this.options || this._normalizeOptions({}));
        const result = { ok: errors.length === 0, errors, warnings, normalized };
        if (!result.ok && options.strict === true) {
            throw new ConfigValidationError("Configuration candidate schema validation failed", { errors });
        }
        return result;
    }

    freeze() {
        if (this.frozen === true) return;
        deepFreeze(this.snapshotRef);
        this.frozen = true;
    }

    unfreeze() {
        this.frozen = false; // new publish will create new object anyway
    }


    usePlugin(...plugins) {
        this.usePlugins(...plugins);
        return this;
    }

    // Register a plugin or a legacy loader/transform/sink/hook bundle.
    // Legacy shapes are applied synchronously; lifecycle plugins are installed
    // through the bounded enterprise PluginManager without changing return values.
    use(plugin, pluginOptions = {}) {
        if (this.options === undefined) this.options = this._normalizeOptions({});
        if (!plugin) return false;

        const record = { loaders: [], transforms: [], sinks: [], hooks: [] };
        const addLoader = (loader) => {
            if (loader && typeof loader.match === "function" && typeof loader.load === "function") {
                this.options.loaders.push(loader);
                this.options.loaders.sort((left, right) => Number(right.priority || 0) - Number(left.priority || 0));
                record.loaders.push(loader);
            }
        };
        const addTransform = (transform) => {
            if (typeof transform === "function") {
                this.options.transforms.push(transform);
                record.transforms.push(transform);
            }
        };
        const addSink = (sink) => {
            if (sink && typeof sink.persist === "function") {
                this.options.sinks.push(sink);
                record.sinks.push(sink);
            }
        };
        const addHook = (hook) => {
            if (hook && typeof hook === "object") {
                this.options.hooks.push(hook);
                record.hooks.push(hook);
            }
        };

        let name = plugin.name || plugin.constructor?.name || null;
        if (plugin && typeof plugin.match === "function" && typeof plugin.load === "function") addLoader(plugin);
        else if (typeof plugin === "function" && !(plugin.prototype && typeof plugin.prototype.install === "function")) addTransform(plugin);
        else if (plugin && typeof plugin.persist === "function" && !plugin.install && !plugin.setup) addSink(plugin);
        else if (plugin && typeof plugin === "object") {
            for (const loader of plugin.loaders || []) addLoader(loader);
            for (const transform of plugin.transforms || []) addTransform(transform);
            for (const sink of plugin.sinks || []) addSink(sink);
            for (const hook of plugin.hooks || []) addHook(hook);
            if (plugin.beforeDiscover || plugin.afterDiscover || plugin.beforeLoad || plugin.afterLoad || plugin.beforeCompile || plugin.afterCompile || plugin.onReloadStart || plugin.onReloadComplete) addHook(plugin);
        }

        const lifecyclePlugin = (typeof plugin === "function" && plugin.prototype && typeof plugin.prototype.install === "function")
            || (plugin && typeof plugin === "object" && (plugin.install || plugin.setup || plugin.start || plugin.stop || plugin.dispose || plugin.dependencies || plugin.capabilities));
        if (lifecyclePlugin) {
            const promise = this.pluginManager.install(plugin, { service: this, kernel: this }, pluginOptions)
                .catch((error) => {
                    this._emitError(error);
                    if (this.options?.strict === true) throw error;
                    return undefined;
                });
            this._pluginInstallPromises.add(promise);
            promise.finally(() => this._pluginInstallPromises.delete(promise));
        }

        if (name || record.loaders.length || record.transforms.length || record.sinks.length || record.hooks.length) {
            name = name || `plugin-${this.plugins.size + 1}`;
            this.plugins.set(name, record);
            return name;
        }
        return lifecyclePlugin ? (name || true) : false;
    }

    usePlugins(...items) {
        for (const item of items) {
            if (!item) continue;
            if (Array.isArray(item)) this.use(item[0], item[1] || {});
            else if (typeof item === "object" && (item.plugin || item.instance)) this.use(item.plugin || item.instance, item.options || item.opts || {});
            else this.use(item);
        }
        return this;
    }

    unuse(name) {
        const key = String(name || "");
        let removed = false;
        if (this.plugins.has(key)) {
            const record = this.plugins.get(key);
            const drop = (target, entries) => {
                for (const entry of entries || []) {
                    const index = target.indexOf(entry);
                    if (index !== -1) target.splice(index, 1);
                }
            };
            drop(this.options.loaders, record.loaders);
            drop(this.options.transforms, record.transforms);
            drop(this.options.sinks, record.sinks);
            drop(this.options.hooks, record.hooks);
            this.plugins.delete(key);
            removed = true;
        }
        if (this.pluginManager.plugins.has(key)) {
            void this.pluginManager.uninstall(key, { service: this, kernel: this }).catch((error) => this._emitError(error));
            removed = true;
        }
        return removed;
    }

    listPlugins() {
        const lifecycle = new Map(this.pluginManager.snapshot().plugins.map((entry) => [entry.name, entry]));
        const output = [];
        for (const [name, record] of this.plugins) {
            output.push({
                name,
                loaders: record.loaders.length,
                transforms: record.transforms.length,
                sinks: record.sinks.length,
                hooks: record.hooks.length,
                lifecycle: lifecycle.get(name) || null,
            });
            lifecycle.delete(name);
        }
        for (const entry of lifecycle.values()) output.push({ ...entry, loaders: 0, transforms: 0, sinks: 0, hooks: 0, lifecycle: entry });
        return output;
    }

    // Apply environment variables to the current snapshot and republish atomically.
    // This is synchronous, does not touch disk, and records provenance as 'envvars'.
    overlayEnv(opts) {
        if (this.loaded === false) {
            if (this.options && this.options.strict === true) {
                throw new Error("Config not loaded; call boot() or loadSnapshot() first");
            }
            return false;
        }
        const prefix = opts && typeof opts.prefix === "string" ? opts.prefix : (this.options && this.options.envOverlayPrefix) || "";
        const delim = opts && typeof opts.delim === "string" ? opts.delim : (this.options && this.options.envOverlayDelim) || "__";

        const next = safeClone(this.snapshotRef);
        overlayEnvToTree(next, { prefix, delim }, { layer: "envvars", file: "(process.env)" }, this.provenanceMap);
        this._publish(next);
        return true;
    }

    // Alias for DX
    applyEnvOverlay(opts) {
        return this.overlayEnv(opts);
    }

    // Preview environment overlay without publishing.
    // Returns a diff object and a boolean flag indicating any change.
    // Does NOT mutate this.snapshotRef nor this.provenanceMap.

    overlayEnvPreview(opts) {
        if (this.loaded === false) {
            if (this.options && this.options.strict === true) {
                throw new Error("Config not loaded; call boot() or loadSnapshot() first");
            }
            return { changed: false, diff: {} };
        }
        const prefix = opts && typeof opts.prefix === "string" ? opts.prefix : (this.options && this.options.envOverlayPrefix) || "";
        const delim = opts && typeof opts.delim === "string" ? opts.delim : (this.options && this.options.envOverlayDelim) || "__";
        const includeSnapshot = Boolean(opts && opts.includeSnapshot === true);
        const wantRedactedSnapshot = Boolean(opts && opts.redacted === true);
        const wantRedactedDiff = Boolean(opts && opts.redactDiff === true);

        const before = this.snapshotRef;
        const next = safeClone(before);

        // Use a throwaway provenance map to avoid mutating the main one.
        const tmpProvenance = new Map();
        overlayEnvToTree(next, { prefix, delim }, { layer: "envvars", file: "(process.env)" }, tmpProvenance);

        const rawDiff = diffObjects(before, next);
        let diff = rawDiff;
        if (wantRedactedDiff === true) {
            const redactPaths = this.options && Array.isArray(this.options.redactPaths) ? this.options.redactPaths : [];
            const redacted = {};
            for (const k of Object.keys(rawDiff)) {
                if (shouldRedactForDiff(k, redactPaths)) {
                    const fromVal = rawDiff[k] ? rawDiff[k].from : undefined;
                    const toVal = rawDiff[k] ? rawDiff[k].to : undefined;
                    redacted[k] = { from: redactValue(fromVal), to: redactValue(toVal) };
                } else {
                    redacted[k] = rawDiff[k];
                }
            }
            diff = redacted;
        }

        const changed = Object.keys(diff).length > 0;

        if (includeSnapshot === true) {
            const redactPaths = this.options && Array.isArray(this.options.redactPaths) ? this.options.redactPaths : [];
            const outSnap = wantRedactedSnapshot === true ? redactClone(next, redactPaths) : next;
            return { changed, diff, snapshot: outSnap };
        }
        return { changed, diff };
    }

    // Alias for DX
    overlayEnvDryRun(opts) {
        return this.overlayEnvPreview(opts);
    }

    // Hydrate an already-compiled snapshot synchronously.
    // Optional opts lets you set options so reload() can discover/watch files later.
    loadSnapshot(obj, opts) {
        if (!isPlainObject(obj)) {
            const error = new ConfigError("loadSnapshot requires a plain object snapshot", { code: "CONFIG_SNAPSHOT_INVALID", stage: "snapshot" });
            this._emitError(error);
            if (this.options?.strict === true) throw error;
            return false;
        }
        if (opts !== undefined || this.options === undefined) this.options = this._normalizeOptions(opts || {});
        this.configureEnterpriseRuntime?.(this.options);
        this.pluginManager.configure({
            duplicate: this.options.compatibility.pluginDuplicatePolicy,
            errorPolicy: this.options.compatibility.hookErrorPolicy,
            timeoutMs: this.options.hookTimeoutMs,
        });
        this.schemaRegistry.options.unknownKeys = this.options.unknownKeys;
        let candidate = safeClone(obj);
        if (this.options.schema) {
            const validation = validateSchemaSnapshot(candidate, this.options.schema, { coerce: this.options.coerceSchemaValues, unknownKeys: this.options.unknownKeys, maxErrors: this.options.maxValidationErrors });
            this.errorsList = validation.errors;
            this.warningsList = validation.warnings;
            if (!validation.ok && this.options.strict === true) throw new ConfigValidationError("Snapshot schema validation failed", { errors: validation.errors });
            if (validation.normalized) candidate = validation.normalized;
        }
        if (this.schemaRegistry.entries().length) {
            const registryValidation = this.schemaRegistry.validateSync(candidate, {
                unknownKeys: this.options.unknownKeys,
                maxErrors: this.options.maxValidationErrors,
                context: { environment: this.options.env, service: this },
                throw: false,
                rejectAsync: true,
            });
            this.errorsList = [...this.errorsList, ...registryValidation.errors];
            this.warningsList = [...this.warningsList, ...registryValidation.warnings];
            for (const pathValue of registryValidation.sensitivePaths || []) this._schemaSensitivePaths.add(pathValue);
            for (const pathValue of registryValidation.mutablePaths || []) this._schemaMutablePaths.add(pathValue);
            this.options.redactPaths = Array.from(new Set([...this.options.redactPaths, ...this._schemaSensitivePaths]));
            if (!registryValidation.ok && this.options.strict === true) throw new ConfigValidationError("Snapshot schema registry validation failed", { errors: registryValidation.errors });
            for (const key of Object.keys(candidate)) delete candidate[key];
            Object.assign(candidate, registryValidation.normalized);
        }
        assertConfigLimits(candidate, this.options);
        this.provenanceMap = new Map();
        this._publish(candidate, { source: "snapshot", actor: "system" });
        this.loaded = true;
        this.lifecycleController.transition("ready", { force: true });
        return true;
    }

    reload() {
        return this.lifecycleController.singleFlight("reload", async () => {
            if (this.loaded === false) return this.boot(this.options || {});
            if (this._closed) throw new ConfigError("Config service is closed", { code: "CONFIG_SERVICE_CLOSED", stage: "reload" });
            const generation = this.lifecycleController.nextGeneration();
            this.lifecycleController.transition("reloading", { force: true });
            const before = this.snapshotRef;
            try {
                await this._runHook("onReloadStart", { options: this.options, generation });
                const candidate = await this._buildCandidate("reload");
                if (!this.lifecycleController.isCurrent(generation)) return {};
                this._publish(candidate.snapshot, { source: "reload", actor: "watcher" });
                const rawDiff = diffObjects(before, this.snapshotRef);
                const emitDiff = this._redactDiff(rawDiff);
                await this._runHook("onReloadComplete", { diff: emitDiff, generation });
                this.emit("reloaded", emitDiff);
                if (this.options.watch === true) await this._setupWatchers(candidate.filesTouched);
                await this._persistLastKnownGood("reload");
                this.lifecycleController.transition("ready", { force: true });
                return emitDiff;
            } catch (error) {
                this.lifecycleController.lastError = { code: error.code || "CONFIG_RELOAD_FAILED", message: error.message, at: new Date().toISOString() };
                this.lifecycleController.transition("degraded", { force: true });
                const payload = { error, retainedVersion: this.version?.(), retainedHash: this.hash?.() };
                try { this.emit("reloadRejected", payload); } catch {}
                this._emitError(error);
                if (this.options.strict === true || this.options.compatibility.failClosedReload === true) throw error;
                return {};
            }
        });
    }

    _redactDiff(rawDiff) {
        if (this.options?.redactDiffOnReload !== true) return rawDiff;
        const redactPaths = Array.isArray(this.options.redactPaths) ? this.options.redactPaths : [];
        const redacted = {};
        for (const key of Object.keys(rawDiff || {})) {
            redacted[key] = shouldRedactForDiff(key, redactPaths)
                ? { from: redactValue(rawDiff[key]?.from), to: redactValue(rawDiff[key]?.to) }
                : rawDiff[key];
        }
        return redacted;
    }

    set(key, value, meta = {}) {
        if (this.options?.allowSet !== true) {
            const error = new ConfigError("Mutation disabled by policy. Enable with { allowSet: true }.", { code: "CONFIG_MUTATION_DISABLED", stage: "mutation", path: key });
            this._emitError(error);
            if (this.options?.strict === true) throw error;
            return false;
        }
        const tokensArr = pathTokens(key);
        setAt(this.runtimeOverrides, tokensArr, safeClone(value));
        const merged = deepMerge(safeClone(this.snapshotRef), this.runtimeOverrides, { layer: "runtime", file: "(runtime)" }, this.provenanceMap, "");
        this._publish(merged, { source: meta.source || "runtime", actor: meta.actor || "runtime" });
        return true;
    }

    merge(obj, meta = {}) {
        if (!isPlainObject(obj)) throw new TypeError("config.merge(object) requires a plain object");
        if (this.options?.allowSet !== true) {
            const error = new ConfigError("Mutation disabled by policy. Enable with { allowSet: true }.", { code: "CONFIG_MUTATION_DISABLED", stage: "mutation" });
            this._emitError(error);
            if (this.options?.strict === true) throw error;
            return false;
        }
        deepMerge(this.runtimeOverrides, obj, { layer: "runtime", file: "(runtime)" }, this.provenanceMap, "");
        const merged = deepMerge(safeClone(this.snapshotRef), obj, { layer: "runtime", file: "(runtime)" }, this.provenanceMap, "");
        this._publish(merged, { source: meta.source || "runtime-merge", actor: meta.actor || "runtime" });
        return true;
    }

    async unset(key, meta = {}) {
        if (this.options?.allowSet !== true) {
            const error = new ConfigError("Mutation disabled by policy. Enable with { allowSet: true }.", { code: "CONFIG_MUTATION_DISABLED", stage: "mutation", path: key });
            if (this.options?.strict === true) throw error;
            this._emitError(error);
            return false;
        }
        const changed = deleteAt(this.runtimeOverrides, pathTokens(key));
        if (!changed) return false;
        const before = this.snapshotRef;
        const candidate = await this._buildCandidate("runtime-delete");
        this._publish(candidate.snapshot, { source: meta.source || "runtime-delete", actor: meta.actor || "runtime" });
        this.emit("reloaded", this._redactDiff(diffObjects(before, this.snapshotRef)));
        return true;
    }

    delete(key, meta = {}) { return this.unset(key, meta); }

    async transaction(fn, meta = {}) {
        if (typeof fn !== "function") throw new TypeError("config.transaction(fn) requires fn");
        if (this.options?.allowSet !== true) throw new ConfigError("Mutation disabled by policy", { code: "CONFIG_MUTATION_DISABLED", stage: "transaction" });
        const previous = this.runtimeOverrides;
        const staged = safeClone(previous);
        const tx = {
            set(path, value) { setAt(staged, pathTokens(path), safeClone(value)); return tx; },
            merge(value) { deepMerge(staged, value, { layer: "runtime", file: "(transaction)" }, new Map(), ""); return tx; },
            delete(path) { deleteAt(staged, pathTokens(path)); return tx; },
            del(path) { return tx.delete(path); },
            snapshot() { return safeClone(staged); },
        };
        await fn(tx);
        this.runtimeOverrides = staged;
        try {
            const before = this.snapshotRef;
            const candidate = await this._buildCandidate("transaction");
            this._publish(candidate.snapshot, { source: meta.source || "transaction", actor: meta.actor || "runtime" });
            return { ok: true, diff: this._redactDiff(diffObjects(before, this.snapshotRef)), snapshot: this.snapshot() };
        } catch (error) {
            this.runtimeOverrides = previous;
            throw error;
        }
    }

    async persist(subtreeKey = "runtime", sinkCtx = {}) {
        if (Array.isArray(this.options.sinks) && this.options.sinks.length > 0) {
            const subtree = subtreeKey ? this.get(subtreeKey) : this.snapshot();
            for (const sink of this.options.sinks) if (typeof sink.persist === "function") await sink.persist(subtreeKey, subtree, sinkCtx);
            return;
        }
        const subtree = subtreeKey ? this.get(subtreeKey) : this.snapshot();
        if (!isPlainObject(subtree)) throw new ConfigError(`persist() expects object subtree, got ${typeof subtree}`, { code: "CONFIG_PERSIST_SUBTREE_INVALID", stage: "persist", path: subtreeKey });
        const rootDir = path.join(this.options.cwd, this.options.dirs[0] || "config", "local");
        let payload = Buffer.from(JSON.stringify(subtree, null, 2), "utf8");
        if (this.options.persistEncrypt === true) {
            const keyStr = this.options.persistKey || process.env.RAWNODE_CONFIG_PERSIST_KEY;
            if (!keyStr || keyStr.length < 32) throw new ConfigError("Missing persist encryption key", { code: "CONFIG_PERSIST_KEY_MISSING", stage: "persist" });
            const key = crypto.createHash("sha256").update(keyStr).digest();
            payload = Buffer.from(aes256gcmEncrypt(payload, key), "utf8");
            key.fill(0);
        }
        await atomicWrite(path.join(rootDir, `${subtreeKey}.json`), payload, 0o600);
    }

    registerSecretProvider(name, provider, options) {
        this.secretManager.register(name, provider, options);
        return this;
    }

    resolveSecret(ref, context) { return this.secretManager.resolve(ref, context); }
    resolveSecrets(value, context) { return this.secretManager.resolveTree(value, context); }
    invalidateSecrets(provider, key) { return this.secretManager.invalidate(provider, key); }
    secretStatus() { return this.secretManager.snapshot(); }

    close() {
        return this.lifecycleController.singleFlight("close", async () => {
            if (this._closed) return this;
            this.lifecycleController.transition("closing", { force: true });
            this._closed = true;
            if (this._watchDebounceTimer) { clearTimeout(this._watchDebounceTimer); this._watchDebounceTimer = null; }
            for (const watcher of this.watchers.values()) { try { watcher.close(); } catch {} }
            this.watchers.clear();
            await Promise.allSettled([
                this.pluginManager.close(),
                this._validationPool.close(),
                this.secretManager.close(),
                ...((this.options?.sinks || []).map((sink) => sink?.close?.()).filter(Boolean)),
            ]);
            this._subscriptions.clear();
            this.loaded = false;
            this.lifecycleController.transition("closed", { force: true });
            try { this.emit("closed"); } catch {}
            return this;
        });
    }

    async [Symbol.asyncDispose]() { await this.close(); }

    // ----------------- internals -----------------

    _normalizeOptions(opts = {}) {
        const compatibility = resolveCompatibilityProfile(opts.profile || opts.compatibility, opts.compatibilityOverrides || {});
        const env = typeof opts.env === "string" ? opts.env : process.env.APP_ENV || process.env.NODE_ENV || "development";
        const production = env === "production" || compatibility.name === "production";
        const lastKnownGoodInput = isPlainObject(opts.lastKnownGood) ? opts.lastKnownGood : {};
        const lastKnownGood = {
            enabled: opts.lastKnownGood === false
                ? false
                : (opts.lastKnownGood === true || lastKnownGoodInput.enabled === true || compatibility.lastKnownGood === true),
            path: lastKnownGoodInput.path || process.env.RAWNODE_CONFIG_LKG_PATH || path.join(typeof opts.cwd === "string" ? opts.cwd : process.cwd(), "storage/framework/config/last-known-good.json"),
            hmacKey: lastKnownGoodInput.hmacKey || process.env.RAWNODE_CONFIG_LKG_HMAC_KEY || "",
            requireSignature: lastKnownGoodInput.requireSignature ?? production,
        };
        const out = {
            cwd: path.resolve(typeof opts.cwd === "string" ? opts.cwd : process.cwd()),
            dirs: Array.isArray(opts.dirs) && opts.dirs.length > 0 ? opts.dirs.slice() : ["config"],
            env,
            production,
            compatibility,
            enterprise: isPlainObject(opts.enterprise) ? safeClone(opts.enterprise) : {},
            profile: compatibility.name,
            watch: opts.watch === true,
            watchPersistent: opts.watchPersistent ?? compatibility.watchPersistent,
            strict: opts.strict ?? compatibility.strictMissingKeys,
            schema: isPlainObject(opts.schema) ? opts.schema : undefined,
            unknownKeys: opts.unknownKeys || compatibility.unknownKeys,
            coerceSchemaValues: opts.coerceSchemaValues !== false,
            maxValidationErrors: Math.max(1, Number(opts.maxValidationErrors) || 250),
            validationWorkers: Math.max(1, Number(opts.validationWorkers) || 1),
            validationMaxQueued: Math.max(1, Number(opts.validationMaxQueued) || 128),
            validationTimeoutMs: Math.max(1, Number(opts.validationTimeoutMs) || 30000),
            workerValidation: opts.workerValidation ?? compatibility.workerValidation,
            workerValidationThresholdBytes: Math.max(1024, Number(opts.workerValidationThresholdBytes) || 512 * 1024),
            redactPaths: Array.from(new Set([
                "secrets",
                "*.password",
                "*.secret",
                "*.token",
                "*.apiKey",
                "*.privateKey",
                "*.passphrase",
                ...(Array.isArray(opts.redactPaths) ? opts.redactPaths : []),
            ])),
            transforms: Array.isArray(opts.transforms) ? opts.transforms.slice() : [],
            loaders: Array.isArray(opts.loaders) ? opts.loaders.slice() : [],
            sinks: Array.isArray(opts.sinks) ? opts.sinks.slice() : [],
            cacheTTLms: Number.isFinite(opts.cacheTTLms) ? opts.cacheTTLms : 0,
            explain: opts.explain !== false,
            enableEval: production ? false : (opts.enableEval === true && compatibility.enableEval !== false),
            evalTimeoutMs: Number.isFinite(opts.evalTimeoutMs) ? opts.evalTimeoutMs : 50,
            envOverlay: opts.envOverlay === true,
            envOverlayPrefix: typeof opts.envOverlayPrefix === "string" ? opts.envOverlayPrefix : "",
            envOverlayDelim: typeof opts.envOverlayDelim === "string" ? opts.envOverlayDelim : "__",
            envFiles: Array.isArray(opts.envFiles) ? opts.envFiles.slice() : [],
            envOverride: opts.envOverride === true,
            debounceMs: Number.isFinite(opts.debounceMs) ? opts.debounceMs : DEFAULT_DEBOUNCE_MS,
            fileEncoding: typeof opts.fileEncoding === "string" ? opts.fileEncoding : "utf8",
            allowSet: opts.allowSet ?? compatibility.allowRuntimeMutation,
            allowJSConfig: opts.allowJSConfig ?? compatibility.executableConfig,
            persistEncrypt: opts.persistEncrypt === true,
            persistKey: typeof opts.persistKey === "string" ? opts.persistKey : undefined,
            logPerformance: opts.logPerformance === true,
            hooks: Array.isArray(opts.hooks) ? opts.hooks.slice() : [],
            hookTimeoutMs: Math.max(1, Number(opts.hookTimeoutMs) || 30000),
            redactDiffOnReload: opts.redactDiffOnReload === true || production,
            filenameNamespace: opts.filenameNamespace !== false,
            maxConfigDepth: Math.max(1, Number(opts.maxConfigDepth) || compatibility.maxConfigDepth),
            maxConfigKeys: Math.max(1, Number(opts.maxConfigKeys) || compatibility.maxConfigKeys),
            maxConfigBytes: Math.max(1024, Number(opts.maxConfigBytes) || compatibility.maxConfigBytes),
            maxFileBytes: Math.max(1024, Number(opts.maxFileBytes) || compatibility.maxFileBytes),
            interpolationFileRootOnly: opts.interpolationFileRootOnly ?? compatibility.interpolationFileRootOnly,
            resolveSecretsOnBoot: opts.resolveSecretsOnBoot === true,
            tenantResolver: typeof opts.tenantResolver === "function" ? opts.tenantResolver : null,
            lastKnownGood,
        };
        out.loaders.sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));
        this.frozen = opts.frozen === true || compatibility.deepFreezeSnapshots === true;
        this._lastKnownGoodStore = lastKnownGood.enabled ? new LastKnownGoodStore(lastKnownGood) : null;
        return out;
    }

    async _discoverAll() {
        const files = [];
        for (const dir of this.options.dirs) {
            const root = resolveConfigDirectory(this.options.cwd, dir);
            const defaultsDir = path.join(root, "defaults");
            const envDir = path.join(root, this.options.env);
            const localDir = path.join(root, "local");

            // 1. defaults/*
            for (const { name, isFile: isF } of await readDirFilesSafe(defaultsDir)) {
                if (isF && isSupportedBaseExt(name)) {
                    files.push({ layer: "defaults", file: path.join(defaultsDir, name) });
                }
            }

            // 2. base (root) *.json|js
            for (const { name, isFile: isF } of await readDirFilesSafe(root)) {
                if (isF && isSupportedBaseExt(name) && !/^secrets\./i.test(name) && name !== ".env") {
                    files.push({ layer: "base", file: path.join(root, name) });
                }
            }

            // 3. env overlay
            for (const { name, isFile: isF } of await readDirFilesSafe(envDir)) {
                if (isF && isSupportedBaseExt(name)) {
                    files.push({ layer: "env", file: path.join(envDir, name) });
                }
            }

            // 4. env vars handled via interpolation + optional overlay; no files here

            // 5. secrets.*
            for (const { name, isFile: isF } of await readDirFilesSafe(root)) {
                if (isF && /^secrets\.(json|js|cjs|mjs)$/i.test(name)) {
                    files.push({ layer: "secrets", file: path.join(root, name) });
                }
            }

            // 6. local/*
            for (const { name, isFile: isF } of await readDirFilesSafe(localDir)) {
                if (isF && isSupportedBaseExt(name)) {
                    files.push({ layer: "local", file: path.join(localDir, name) });
                }
            }
        }
        return files;
    }

    async _loadAndMerge(discovered) {
        const tree = {};
        this.provenanceMap = new Map();
        const ctx = { cwd: this.options.cwd };
        const filesTouched = new Set();
        for (const item of discovered) {
            const ext = path.extname(item.file).toLowerCase();
            const custom = this.options.loaders.find((L) => {
                try {
                    return typeof L.match === "function" && L.match(item.file) === true;
                } catch {
                    return false;
                }
            });
            let obj;
            try {
                const information = await fsp.stat(item.file);
                if (information.size > this.options.maxFileBytes) {
                    throw new ConfigError(`Config file exceeds ${this.options.maxFileBytes} bytes: ${item.file}`, { code: "CONFIG_FILE_TOO_LARGE", stage: "load", source: item.file, details: { bytes: information.size, maxBytes: this.options.maxFileBytes } });
                }
                if (!custom && (ext === ".js" || ext === ".cjs" || ext === ".mjs") && this.options.allowJSConfig !== true) {
                    throw new ConfigError(`Executable config files are disabled by profile: ${item.file}`, { code: "CONFIG_EXECUTABLE_SOURCE_DISABLED", stage: "load", source: item.file });
                }
                await this._runHook("beforeLoad", item);
                if (custom) {
                    obj = await custom.load(item.file);
                } else if (ext === ".json") {
                    obj = await loadJSONC(item.file);
                } else if (ext === ".js" || ext === ".cjs" || ext === ".mjs") {
                    obj = await loadJSModule(item.file, ctx);
                } else {
                    continue;
                }
                if (!isPlainObject(obj)) {
                    throw new Error(`Loader must produce plain object: ${item.file}`);
                }
                await this._runHook("afterLoad", item, obj);
            } catch (e) {
                this._emitError(e);
                if (this.options.strict === true) throw e;
                continue;
            }
            //deepMerge(tree, obj, { layer: item.layer, file: item.file }, this.provenanceMap, "");
            // Namespace by filename (e.g., app.json -> { app: {...} })
            const baseName = path.basename(item.file, path.extname(item.file));
            const toMerge = this.options.filenameNamespace === true ? { [baseName]: obj } : obj;
            deepMerge(tree, toMerge, { layer: item.layer, file: item.file }, this.provenanceMap, "");

            filesTouched.add(item.file);
        }
        // Apply runtime overrides last (if any persisted in memory)
        if (Object.keys(this.runtimeOverrides).length > 0) {
            deepMerge(tree, this.runtimeOverrides, { layer: "runtime", file: "(runtime)" }, this.provenanceMap, "");
        }
        return { tree, filesTouched: Array.from(filesTouched) };
    }

    async _compile(tree) {
        await this._runHook("beforeCompile", { tree });
        const snapshot = safeClone(tree);
        const getRef = (tokensArr) => getAt(snapshot, tokensArr);
        await compileInterpolations(snapshot, this.options, getRef, this.provenanceMap, "", []);
        return snapshot;
    }

    _publish(snapshot, meta = {}) {
        const before = this.snapshotRef;
        const published = snapshot;
        if (this.frozen === true || this.options?.compatibility?.deepFreezeSnapshots === true) deepFreeze(published);
        this.snapshotRef = published;
        const diff = diffObjects(before, published);
        this._lastPublishMeta = Object.freeze({
            source: meta.source || "config",
            actor: meta.actor || "system",
            changedPaths: Object.freeze(Object.keys(diff)),
            publishedAt: new Date().toISOString(),
        });
        this._notifySubscribers(before, published, diff);
        return { before, after: published, diff, meta: this._lastPublishMeta };
    }

    async _setupWatchers(files = []) {
        const desired = new Set();
        for (const file of files) desired.add(path.dirname(file));
        for (const directory of this.options.dirs) desired.add(resolveConfigDirectory(this.options.cwd, directory));

        for (const [directory, watcher] of this.watchers) {
            if (desired.has(directory)) continue;
            try { watcher.close(); } catch {}
            this.watchers.delete(directory);
        }

        const schedule = () => {
            if (this._watchDebounceTimer !== null) clearTimeout(this._watchDebounceTimer);
            this._watchDebounceTimer = setTimeout(() => {
                this._watchDebounceTimer = null;
                this.reload().catch((error) => this._emitError(error));
            }, this.options.debounceMs);
            this._watchDebounceTimer.unref?.();
        };

        for (const directory of desired) {
            if (this.watchers.has(directory)) continue;
            try {
                await fsp.access(directory);
                const watcher = fs.watch(directory, { persistent: this.options.watchPersistent !== false }, schedule);
                if (this.options.watchPersistent === false) watcher.unref?.();
                watcher.on("error", (error) => this._emitError(new ConfigError(`Config watcher failed for ${directory}`, {
                    code: "CONFIG_WATCHER_FAILED",
                    stage: "watch",
                    source: directory,
                    cause: error,
                    recoverable: true,
                })));
                this.watchers.set(directory, watcher);
            } catch (error) {
                if (error?.code !== "ENOENT") this._emitError(error);
            }
        }
    }

    async _runHook(name, ...args) {
        const entries = [];
        for (const hooks of this.options?.hooks || []) {
            if (hooks && typeof hooks[name] === "function") entries.push({ fn: hooks[name], owner: hooks.name || "hook" });
        }
        for (const listener of this.rawListeners(name)) entries.push({ fn: listener, owner: "event-listener" });

        const policy = this.options?.compatibility?.hookErrorPolicy || "isolate";
        for (const entry of entries) {
            try {
                await awaitWithTimeout(
                    entry.fn(...args, { options: this.options, config: this, service: this }),
                    this.options?.hookTimeoutMs || 30_000,
                    `${name} hook (${entry.owner})`,
                );
            } catch (error) {
                this._emitError(error);
                if (policy === "propagate") throw error;
            }
        }

        await this.pluginManager.run(name, args.length === 1 ? args[0] : args, {
            service: this,
            kernel: this,
            diagnostics: { error: (error) => this._emitError(error) },
        });
    }

    _emitError(err) {
        try {
            this.emit("error", err);
        } catch {
            /* never throw */
        }
    }
}

/** ------------------------------------------------------------------------
 * Public Factory + Singleton
 * ---------------------------------------------------------------------- */

function createConfig(opts = {}) {
    const svc = new ConfigService();
    installEnterpriseControlPlane(svc, opts.enterprise || {});
    installEnterpriseRuntime(svc, {
        ...(opts.enterprise || {}),
        profile: opts.profile || opts.compatibility || "compat",
        env: opts.env,
        tenantResolver: opts.tenantResolver,
        lastKnownGood: false,
    });

    // The callable facade is generated from one authoritative surface manifest.
    const bound = createCallableFacade(svc, {
        methods: [
            "defineSchema", "registerSchema", "removeSchema", "migrateSchema", "schemaInfo", "generateTypes",
            "view", "required", "pick", "withContext", "subscribeEnterprise",
            "enterpriseTransaction", "diagnostics", "recoverLastKnownGood", "configureEnterpriseRuntime",
        ],
    });
    Object.defineProperties(bound, {
        enterprise: { enumerable: false, get: () => svc.enterprise },
        profileName: { enumerable: false, get: () => svc.profileName },
        ConfigKernel: { enumerable: false, value: ConfigKernel },
    });

    if (opts.autoboot === true) {
        Promise.resolve().then(() => svc.boot(opts)).catch((error) => svc._emitError(error));
    }
    return bound;
}

const config = createConfig(); // default singleton

export default { createConfig, config, ConfigKernel, ConfigService };
export { createConfig, config, ConfigService, ConfigService as ConfigKernelService, ConfigKernel };



