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
    return x === null || t === "string" || t === "number" || t === "boolean" || t === "bigint" || t === "symbol" || t === "undefined";
}

function deepFreeze(obj) {
    if (isPrimitive(obj)) return obj;
    const s = new Set();
    const stack = [obj];
    while (stack.length) {
        const cur = stack.pop();
        if (s.has(cur)) continue;
        s.add(cur);
        Object.freeze(cur);
        for (const k of Object.keys(cur)) {
            const v = cur[k];
            if (v && typeof v === "object" && !Object.isFrozen(v)) stack.push(v);
        }
    }
    return obj;
}

function safeClone(obj) {
    if (isPrimitive(obj)) return obj;
    if (Array.isArray(obj)) return obj.map(safeClone);
    const out = {};
    for (const k of Object.keys(obj)) {
        out[k] = safeClone(obj[k]);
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
    // exact or prefix match: e.g. 'secrets', 'db.password', 'api.keys'
    for (const mask of redactPaths) {
        if (pathStr === mask) return true;
        if (pathStr.startsWith(mask + ".")) return true;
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
                if (isPrimitive(src[i])) {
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
                if (isPrimitive(src[k])) {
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

function pathTokens(expr) {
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
    if (!BUILTIN_DANGEROUS_KEYS.has(last)) {
        cur[last] = value;
    }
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
                let pth = inner;
                if (!path.isAbsolute(pth)) {
                    pth = path.join(options.cwd, pth);
                }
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

function applyTransforms(snapshot, transforms, provenanceMap) {
    if (!Array.isArray(transforms) || transforms.length === 0) return snapshot;
    const paths = collectAllPaths(snapshot);
    for (const p of paths) {
        const tokensArr = pathTokens(p);
        const val = getAt(snapshot, tokensArr);
        let newVal = val;
        for (const t of transforms) {
            try {
                newVal = t(newVal, { path: p, snapshot });
            } catch (e) {
                // ignore transform error, leave as-is
            }
        }
        if (newVal !== val) {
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

async function loadJSModule(filepath, ctx) {
    // Prefer dynamic import for mjs; try import for js; fallback to require; cjs uses require
    const ext = path.extname(filepath).toLowerCase();
    let mod;
    if (ext === ".mjs") {
        mod = await import(pathToFileURL(filepath).href);
    } else if (ext === ".cjs") {
        //const req = createRequire(import.meta && import.meta.url ? import.meta.url : __filename);
        const req = createRequire(__filename);
        mod = req(filepath);
    } else {
        // .js — attempt import first; if fails, require
        try {
            mod = await import(pathToFileURL(filepath).href);
        } catch {
            const req = createRequire(__filename /* or old import.meta code */);
            mod = req(filepath);
        }
    }

    const exportVal = mod && mod.default !== undefined ? mod.default : mod;
    if (typeof exportVal === "function") {
        const out = await Promise.resolve(exportVal({ env: Object.freeze({ ...process.env }), cwd: ctx.cwd }));
        if (!isPlainObject(out)) throw new Error(`Config producer function did not return object: ${filepath}`);
        return out;
    }
    if (!isPlainObject(exportVal)) {
        throw new Error(`JS config must export object or (ctx)=>object: ${filepath}`);
    }
    return exportVal;
}

async function readDirFilesSafe(dir) {
    try {
        const entries = await fsp.readdir(dir, { withFileTypes: true });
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

async function loadDotEnvFiles(cwd, dirs) {
    const envs = {};
    for (const d of dirs) {
        // allow .env in each root dir
        const p = path.join(cwd, d, ".env");
        try {
            const txt = await fsp.readFile(p, "utf8");
            const kv = parseDotEnv(txt);
            Object.assign(envs, kv);
        } catch {
            // ignore
        }
    }
    // Do not override existing env by default
    for (const [k, v] of Object.entries(envs)) {
        if (process.env[k] === undefined) process.env[k] = v;
    }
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

async function validateMaybeInWorker(snapshot, schema, strictMode) {
    const payloadSize = sizeOfObjectRough({ snapshot, schema });
    const HEAVY = payloadSize > 512 * 1024; // >512KB snapshot+schema
    if (!HEAVY) {
        return validateSnapshotAgainstSchema(snapshot, schema, strictMode);
    }
    // Worker inline: no external files, zero deps.
    const code = `
   // moved import for { parentPort, workerData }
    (${validateSnapshotAgainstSchema.toString()});
    const res = validateSnapshotAgainstSchema(workerData.snapshot, workerData.schema, false);
    parentPort.postMessage(res);
  `;
    return new Promise((resolve) => {
        const w = new worker_threads.Worker(code, { eval: true, workerData: { snapshot, schema } });
        w.once("message", (msg) => resolve({ ok: msg.ok, errors: msg.errors || [] }));
        w.once("error", () => resolve({ ok: false, errors: [{ path: "", message: "Worker validation error" }] }));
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
        this.frozen = false;
        this.watchers = new Map();
        this.runtimeOverrides = {};
        this.plugins = new Map(); // name -> { loaders, transforms, sinks, hooks }

        this.layerOrder = ["defaults", "base", "env", "envvars", "secrets", "local", "runtime"];
    }

    async boot(opts = {}) {
        if (this.loaded === true) return this;
        this.options = this._normalizeOptions(opts);
        await this._runHook("beforeDiscover", { options: this.options });

        const t0 = performance.now();

        await loadDotEnvFiles(this.options.cwd, this.options.dirs); // .env -> process.env (no override)
        const discovered = await this._discoverAll();
        await this._runHook("afterDiscover", { options: this.options, files: discovered });

        const { tree, filesTouched } = await this._loadAndMerge(discovered);
        let compiled = await this._compile(tree);
        compiled = applyTransforms(compiled, this.options.transforms, this.provenanceMap);

        if (this.options.envOverlay === true) {
            overlayEnvToTree(compiled, { prefix: this.options.envOverlayPrefix, delim: this.options.envOverlayDelim }, { layer: "envvars", file: "(process.env)" }, this.provenanceMap);
        }

        if (this.options.schema) {
            const vres = await validateMaybeInWorker(compiled, this.options.schema, this.options.strict);
            this.errorsList = vres.errors;
            await this._runHook("afterCompile", { snapshot: compiled, validation: vres });
            if (this.options.strict === true && vres.ok === false) {
                const err = new Error("Schema validation failed on boot");
                err.errors = vres.errors;
                this._emitError(err);
                throw err;
            }
        } else {
            await this._runHook("afterCompile", { snapshot: compiled });
        }

        this._publish(compiled);
        this.loaded = true;

        if (this.options.watch === true) {
            await this._setupWatchers(filesTouched);
        }

        const t1 = performance.now();
        if (this.options.logPerformance === true) {
            // We never log secrets; timing only
            process.stdout.write(`[rawnode-config] boot in ${(t1 - t0).toFixed(1)} ms${os.EOL}`);
        }
        return this;
    }

    // Namespace accessor: config('db') → view with get/has/keys/snapshot
    namespace(ns) {
        const baseTokens = pathTokens(ns);
        const svc = this;
        return {
            get(key, def) {
                const tokensArr = key ? baseTokens.concat(pathTokens(key)) : baseTokens.slice();
                return svc.getByTokens(tokensArr, def);
            },
            has(key) {
                const tokensArr = key ? baseTokens.concat(pathTokens(key)) : baseTokens.slice();
                return svc.hasByTokens(tokensArr);
            },
            keys() {
                const node = getAt(svc.snapshotRef, baseTokens);
                return node && typeof node === "object" ? Object.keys(node) : [];
            },
            snapshot() {
                const node = getAt(svc.snapshotRef, baseTokens);
                return safeClone(node);
            },
        };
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

    getByTokens(tokensArr, def) {
        const v = getAt(this.snapshotRef, tokensArr);
        if (v === undefined) {
            if (this.options.strict === true && def === undefined) {
                const err = new Error(`Missing config key: ${tokensArr.join(".")}`);
                this._emitError(err);
                throw err;
            }
            return def;
        }
        return v;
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
        if (this.options.strict === true) throw new Error(`Expected one of ${allowed.join(", ")} at ${key}`);
        return undefined;
    }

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

    async validate(strict = this.options && this.options.strict === true) {
        if (this.loaded === false) {
            if (strict === true) {
                throw new Error("Config not loaded; call boot() or loadSnapshot() first");
            }
            return { ok: true, errors: [] };
        }
        if (!this.options || !this.options.schema) {
            return { ok: true, errors: [] };
        }
        const vres = await validateMaybeInWorker(this.snapshotRef, this.options.schema, strict);
        this.errorsList = Array.isArray(vres.errors) ? vres.errors : [];
        if (strict === true && vres.ok === false) {
            const err = new Error("Schema validation failed");
            err.errors = vres.errors;
            this._emitError(err);
            throw err;
        }
        return vres;
    }

    freeze() {
        if (this.frozen === true) return;
        deepFreeze(this.snapshotRef);
        this.frozen = true;
    }

    unfreeze() {
        this.frozen = false; // new publish will create new object anyway
    }


    usePlugin() {
    for (let i = 0; i < arguments.length; i += 1) {
        let p = arguments[i];
        if (p === undefined || p === null) { continue; }
        // Accept classes or instances; instantiate if needed
        if (typeof p === 'function' && p.prototype && typeof p.prototype.install === 'function') {
            try { p = new p(); } catch (_e) { /* ignore instantiation errors */ }
        }
        if (p && typeof p.install === 'function') {
            try { p.install(this); } catch (e) { this._emitError(e); }
            const name = p.name || (p.constructor && p.constructor.name) || 'plugin';
            this.plugins.set(name, { loaders: [], transforms: [], sinks: [], hooks: [] });
        } else {
            // Fallback to existing shapes (transform/loader/sink/hook/bundle)
            this.use(p);
        }
    }
    return this;
}


    // Register a plugin or bundle of plugins at runtime.
    // Accepts: a single loader/transform/sink/hook object OR a bundle { name, loaders?, transforms?, sinks?, hooks? }.
    // Returns the plugin name (if provided) or true.
    use(plugin) {
        if (this.options === undefined) this.options = this._normalizeOptions({});
        const addLoader = (L) => {
            if (L && typeof L.match === "function" && typeof L.load === "function") {
                this.options.loaders.push(L);
                this.options.loaders.sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));
            }
        };
        const addTransform = (T) => {
            if (typeof T === "function") this.options.transforms.push(T);
        };
        const addSink = (S) => {
            if (S && typeof S.persist === "function") this.options.sinks.push(S);
        };
        const addHooks = (H) => {
            if (H && typeof H === "object") {
                if (!Array.isArray(this.options.hooks)) this.options.hooks = [];
                this.options.hooks.push(H);
            }
        };

        // Single‑type shorthands
        if (plugin && typeof plugin.match === "function" && typeof plugin.load === "function") {
            addLoader(plugin);
            return plugin.name || true;
        }
        if (typeof plugin === "function") {
            addTransform(plugin);
            return true;
        }
        if (plugin && typeof plugin.persist === "function") {
            addSink(plugin);
            return plugin.name || true;
        }
        if (plugin && typeof plugin === "object" && (plugin.beforeDiscover || plugin.afterCompile || plugin.onReloadComplete)) {
            addHooks(plugin);
            return plugin.name || true;
        }

        // Bundle
        if (plugin && typeof plugin === "object") {
            const name = plugin.name;
            if (Array.isArray(plugin.loaders)) for (const L of plugin.loaders) addLoader(L);
            if (Array.isArray(plugin.transforms)) for (const T of plugin.transforms) addTransform(T);
            if (Array.isArray(plugin.sinks)) for (const S of plugin.sinks) addSink(S);
            if (Array.isArray(plugin.hooks)) for (const H of plugin.hooks) addHooks(H);
            if (name) this.plugins.set(name, { loaders: plugin.loaders || [], transforms: plugin.transforms || [], sinks: plugin.sinks || [], hooks: plugin.hooks || [] });
            return name || true;
        }
        return false;
    }



        usePlugins(/* ...items */) {
        for (let i = 0; i < arguments.length; i += 1) {
            let it = arguments[i];
            if (!it) continue;

            // Normalize shapes: [plugin, opts], { plugin, options }, instance, or ctor
            let plugin = it;
            let opts = {};
            if (Array.isArray(it)) {
                plugin = it[0];
                opts = it[1] || {};
            } else if (typeof it === 'object' && (it.plugin || it.instance)) {
                plugin = it.plugin || it.instance;
                opts = it.options || it.opts || {};
            }

            if (!plugin) continue;

            try {
                if (typeof plugin.install === 'function') {
                    plugin.install(this, opts);
                    continue;
                }
                if (typeof plugin === 'function' && plugin.prototype && typeof plugin.prototype.install === 'function') {
                    const inst = new plugin(opts, this);
                    if (inst && typeof inst.install === 'function') inst.install(this, opts);
                    continue;
                }
                // Defer to existing single‑plugin bridge (loaders/transforms/sinks/hooks/bundles)
                this.use(plugin);
            } catch (e) {
                this._emitError(e);
            }
        }
        return this;
    }


    // Remove a previously registered bundle by name (no‑op if unknown).
    unuse(name) {
        if (!name || !this.plugins.has(name)) return false;
        const p = this.plugins.get(name);
        const drop = (arr, items) => {
            if (!Array.isArray(arr) || !Array.isArray(items)) return;
            for (const it of items) {
                const idx = arr.indexOf(it);
                if (idx >= 0) arr.splice(idx, 1);
            }
        };
        drop(this.options.loaders, p.loaders);
        drop(this.options.transforms, p.transforms);
        drop(this.options.sinks, p.sinks);
        if (Array.isArray(this.options.hooks)) drop(this.options.hooks, p.hooks);
        this.plugins.delete(name);
        return true;
    }

    listPlugins() {
        const out = [];
        for (const [name, rec] of this.plugins.entries()) {
            out.push({ name, loaders: (rec.loaders || []).length, transforms: (rec.transforms || []).length, sinks: (rec.sinks || []).length, hooks: (rec.hooks || []).length });
        }
        return out;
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
            const err = new Error("loadSnapshot requires a plain object snapshot");
            this._emitError(err);
            if (this.options && this.options.strict === true) throw err;
            return false;
        }
        if (opts !== undefined) {
            this.options = this._normalizeOptions(opts);
        } else if (this.options === undefined) {
            this.options = this._normalizeOptions({});
        }
        this.provenanceMap = new Map(); // unknown for prebaked snapshot unless provided
        this._publish(safeClone(obj));
        this.loaded = true;
        return true;
    }

    async reload() {
        if (this.loaded === false) {
            return this.boot(this.options || {});
        }
        await this._runHook("onReloadStart", { options: this.options });
        const discovered = await this._discoverAll();
        const oldSnap = this.snapshotRef;
        //const { tree } = await this._loadAndMerge(discovered);
        const { tree, filesTouched } = await this._loadAndMerge(discovered);

        let compiled = await this._compile(tree);
        compiled = applyTransforms(compiled, this.options.transforms, this.provenanceMap);

        if (this.options.envOverlay === true) {
            overlayEnvToTree(compiled, { prefix: this.options.envOverlayPrefix, delim: this.options.envOverlayDelim }, { layer: "envvars", file: "(process.env)" }, this.provenanceMap);
        }

        if (this.options.schema) {
            const vres = await validateMaybeInWorker(compiled, this.options.schema, this.options.strict);
            this.errorsList = vres.errors;
            if (this.options.strict === true && vres.ok === false) {
                const err = new Error("Schema validation failed on reload");
                err.errors = vres.errors;
                this._emitError(err);
                throw err;
            }
        }

        // Build diff, optionally redact it for emission
        const rawDiff = diffObjects(oldSnap, this.snapshotRef);
        let emitDiff = rawDiff;

        if (this.options && this.options.redactDiffOnReload === true) {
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
            emitDiff = redacted;
        }

        await this._runHook("onReloadComplete", { diff: emitDiff });
        this.emit("reloaded", emitDiff);

        // If you previously applied the watchers patch to use filesTouched, keep it here:
        if (this.options && this.options.watch === true) {
            await this._setupWatchers(filesTouched);
        }

        return emitDiff;

        // this._publish(compiled);
        // const diff = diffObjects(oldSnap, this.snapshotRef);
        // await this._runHook("onReloadComplete", { diff });
        // this.emit("reloaded", diff);
        // if (this.options && this.options.watch === true) {
        //     await this._setupWatchers(filesTouched);
        // }

        // return diff;
    }

    set(key, value) {
        if (this.options.allowSet !== true) {
            const err = new Error("Mutation disabled by policy. Enable with { allowSet: true }.");
            this._emitError(err);
            if (this.options.strict === true) throw err;
            return false;
        }
        const tokensArr = pathTokens(key);
        setAt(this.runtimeOverrides, tokensArr, value);
        // Merge runtime over snapshot and republish atomically (runtime is highest layer)
        const merged = deepMerge(safeClone(this.snapshotRef), this.runtimeOverrides, { layer: "runtime", file: "(runtime)" }, this.provenanceMap, "");
        this._publish(merged);
        return true;
    }

    async persist(subtreeKey = "runtime", sinkCtx = {}) {
        // plugin sink has priority
        if (Array.isArray(this.options.sinks) && this.options.sinks.length > 0) {
            const subtree = subtreeKey ? this.get(subtreeKey) : this.snapshot();
            for (const sink of this.options.sinks) {
                if (typeof sink.persist === "function") {
                    await sink.persist(subtreeKey, subtree, sinkCtx);
                }
            }
            return;
        }
        // default filesystem writer to config/local/<subtreeKey>.json (atomic)
        const subtree = subtreeKey ? this.get(subtreeKey) : this.snapshot();
        if (!isPlainObject(subtree)) {
            throw new Error(`persist() expects object subtree, got ${typeof subtree}`);
        }
        const rootDir = path.join(this.options.cwd, this.options.dirs[0] || "config", "local");
        await fsp.mkdir(rootDir, { recursive: true });
        let payload = Buffer.from(JSON.stringify(subtree, null, 2), "utf8");
        if (this.options.persistEncrypt === true) {
            const keyStr = this.options.persistKey || process.env.RAWNODE_CONFIG_PERSIST_KEY;
            if (!keyStr || keyStr.length < 32) throw new Error("Missing persist key (RAWNODE_CONFIG_PERSIST_KEY) for encryption (32+ chars)");
            const key = crypto.createHash("sha256").update(keyStr).digest();
            const encB64 = aes256gcmEncrypt(payload, key);
            payload = Buffer.from(encB64, "utf8");
        }
        const target = path.join(rootDir, `${subtreeKey}.json`);
        const tmp = `${target}.tmp`;
        await fsp.writeFile(tmp, payload);
        await fsp
            .fsync(
                await fsp
                    .open(tmp, "r")
                    .then((h) => {
                        const fd = h.fd;
                        h.close();
                        return fd;
                    })
                    .catch(() => 0)
            )
            .catch(() => {});
        await fsp.rename(tmp, target);
    }

    // ----------------- internals -----------------

    _normalizeOptions(opts) {
        const out = {
            cwd: typeof opts.cwd === "string" ? opts.cwd : process.cwd(),
            dirs: Array.isArray(opts.dirs) && opts.dirs.length > 0 ? opts.dirs.slice() : ["config"],
            env: typeof opts.env === "string" ? opts.env : process.env.NODE_ENV || "development",
            watch: opts.watch === true,
            strict: opts.strict === true,
            schema: isPlainObject(opts.schema) ? safeClone(opts.schema) : undefined,
            redactPaths: Array.isArray(opts.redactPaths) ? opts.redactPaths.slice() : [],
            transforms: Array.isArray(opts.transforms) ? opts.transforms.slice() : [],
            loaders: Array.isArray(opts.loaders) ? opts.loaders.slice() : [],
            sinks: Array.isArray(opts.sinks) ? opts.sinks.slice() : [],
            cacheTTLms: Number.isFinite(opts.cacheTTLms) ? opts.cacheTTLms : 0,
            explain: opts.explain !== false,
            enableEval: opts.enableEval === true,
            evalTimeoutMs: Number.isFinite(opts.evalTimeoutMs) ? opts.evalTimeoutMs : 50,
            envOverlay: opts.envOverlay === true,
            envOverlayPrefix: typeof opts.envOverlayPrefix === "string" ? opts.envOverlayPrefix : "",
            envOverlayDelim: typeof opts.envOverlayDelim === "string" ? opts.envOverlayDelim : "__",
            debounceMs: Number.isFinite(opts.debounceMs) ? opts.debounceMs : DEFAULT_DEBOUNCE_MS,
            fileEncoding: "utf8",
            allowSet: opts.allowSet === true,
            persistEncrypt: opts.persistEncrypt === true,
            persistKey: typeof opts.persistKey === "string" ? opts.persistKey : undefined,
            logPerformance: opts.logPerformance === true,
            hooks: Array.isArray(opts.hooks) ? opts.hooks.slice() : [],

            redactDiffOnReload: opts.redactDiffOnReload === true,

            filenameNamespace: opts.filenameNamespace !== false,
        };
        // sort loaders by priority
        out.loaders.sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));
        return out;
    }

    async _discoverAll() {
        const files = [];
        for (const dir of this.options.dirs) {
            const root = path.join(this.options.cwd, dir);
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

    _publish(snapshot) {
        // Atomic pointer swap
        const pub = snapshot;
        if (this.frozen === true) deepFreeze(pub);
        this.snapshotRef = pub;
    }

    async _setupWatchers(files) {
        // watch parent directories; debounce reload
        const dirs = new Set(files.map((f) => path.dirname(f)));
        const debounceMs = this.options.debounceMs;
        let timer = null;
        const schedule = () => {
            if (timer !== null) clearTimeout(timer);
            timer = setTimeout(() => {
                timer = null;
                this.reload().catch((e) => this._emitError(e));
            }, debounceMs);
        };
        for (const d of dirs) {
            if (this.watchers.has(d)) continue;
            try {
                const watcher = fs.watch(d, { persistent: true }, (_event, _file) => {
                    schedule();
                });
                this.watchers.set(d, watcher);
            } catch (e) {
                this._emitError(e);
            }
        }
    }

    async _runHook(name, ...args) {
        // lifecycle hooks via options + EventEmitter listeners
        const list = [];
        if (Array.isArray(this.options.hooks) && this.options.hooks.length > 0) {
            for (const h of this.options.hooks) {
                if (typeof h[name] === "function") list.push(h[name]);
            }
        }
        // emit event for external listeners (non-throwing)
        this.emit(name, ...args);
        for (const fn of list) {
            try {
                await fn(...args, { options: this.options });
            } catch (e) {
                this._emitError(e);
            }
        }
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

function createConfig(opts) {
  const svc = new ConfigService();
  installEnterpriseControlPlane(svc, opts?.enterprise || {});
    if (opts && opts.autoboot === true) {
        // Fire and forget boot; caller can await if they want
        // (We intentionally do not block creation)
        Promise.resolve()
            .then(() => svc.boot(opts))
            .catch((e) => svc._emitError(e));
    } else {
        // no-op, user will call .boot()
    }
    const bound = svc.call.bind(svc);
    // attach methods
    bound.boot = svc.boot.bind(svc);
    bound.reload = svc.reload.bind(svc);
    bound.freeze = svc.freeze.bind(svc);
    bound.unfreeze = svc.unfreeze.bind(svc);
    bound.get = svc.get.bind(svc);
    bound.getNumber = svc.getNumber.bind(svc);
    bound.getBoolean = svc.getBoolean.bind(svc);
    bound.getArray = svc.getArray.bind(svc);
    bound.getEnum = svc.getEnum.bind(svc);
    bound.has = svc.has.bind(svc);
    bound.keys = svc.keys.bind(svc);
    bound.entries = svc.entries.bind(svc);
    bound.snapshot = svc.snapshot.bind(svc);
    bound.toJSON = svc.toJSON.bind(svc);
    bound.explain = svc.explain.bind(svc);
    bound.errors = svc.errors.bind(svc);
    bound.set = svc.set.bind(svc);
    bound.persist = svc.persist.bind(svc);
    bound.on = svc.on.bind(svc);
    bound.namespace = svc.namespace.bind(svc);
    // Expose raw service for advanced use (not recommended for app code)
    bound._service = svc;
    bound.use = svc.use.bind(svc);
        bound.usePlugin = svc.usePlugin.bind(svc);

    bound.unuse = svc.unuse.bind(svc);
    bound.listPlugins = svc.listPlugins.bind(svc);

    bound.overlayEnvPreview = svc.overlayEnvPreview.bind(svc);
    bound.overlayEnvDryRun = svc.overlayEnvDryRun.bind(svc);

    bound.overlayEnv = svc.overlayEnv.bind(svc);
    bound.applyEnvOverlay = svc.applyEnvOverlay.bind(svc);

    bound.validate = svc.validate.bind(svc);
    //bound.compile = svc.compile.bind(svc);
    bound.loadSnapshot = svc.loadSnapshot.bind(svc);

    return bound;
}

const config = createConfig(); // default singleton

export default { createConfig, config };
export  { createConfig, config };


