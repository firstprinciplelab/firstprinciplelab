

"use strict";
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import RawNodeDotenvTransform from "../transform/index.js";
import stats from "../stats/index.js";
import * as __ns__expander_index_js from "../expander/index.js";
import * as __ns__watcher_index_js from "../watcher/index.js";
import { parseLine } from "../parser/index.js";
import { defineSchema } from "../schema/index.js";
import { decryptFile } from "../enc/index.js";
import { hooks, use, bus } from "../hooks/index.js";
import { maskConfig, defaultPredicate } from "../redact/index.js";
import { CODES, err } from "../errors/index.js";


// src/submodules/dotenv/index.js

/**
 * Public API:
 *   - RawNodeDotenvTransform (streaming lexer/parser)
 *   - Dotenv.{ config, parse, expand, apply, defineSchema, watch, hooks, use, stats }
 */
// moved import for fs// moved import for fsp// moved import for path// moved import for RawNodeDotenvTransform// moved import for { parseLine }const doExpand = __ns__expander_index_js.expand;// moved import for { defineSchema }// moved import for { decryptFile }const watchImpl = __ns__watcher_index_js.watch;// moved import for { hooks, use, bus }// moved import for stats// moved import for { maskConfig, defaultPredicate }// moved import for { CODES, err }

function nowMs() {
    const [s, n] = process.hrtime();
    return s * 1000 + n / 1e6;
}

function resolveDefaultLayers(env) {
    const nodeEnv = env || process.env.NODE_ENV || "";
    const cwd = process.cwd();
    const list = [
        // The following symbolic names are handled inside config():
        { path: ":explicit:", strategy: "override" },
        { path: ":process.env:", strategy: "ignore" },
        { path: path.join(cwd, `.env.local`), strategy: "setOnly" },
        { path: path.join(cwd, `.env.${nodeEnv}.local`), strategy: "setOnly" },
        { path: path.join(cwd, `.env.${nodeEnv}`), strategy: "setOnly" },
        { path: path.join(cwd, `.env`), strategy: "setOnly" },
        { path: ":defaults:", strategy: "setOnly" },
    ];
    return list;
}

async function readEnvFileStream(file, opts) {
    const t0 = nowMs();
    const transform = new RawNodeDotenvTransform({ keyPattern: opts.keyPattern, yieldEvery: 2500 });
    const readable = fs.createReadStream(file, { encoding: "utf8" });
    const entries = [];
    let bytes = 0;

    return new Promise((resolve, reject) => {
        readable.on("data", (chunk) => {
            bytes += Buffer.byteLength(chunk);
        });
        transform.on("data", (rec) => {
            if (rec && rec.key) entries.push(rec);
        });
        transform.on("error", reject);
        readable.on("error", reject);
        readable.on("end", () => {
            stats.counters.dotenv_files_parsed_total.inc(1);
            stats.counters.dotenv_bytes_parsed_total.inc(bytes);
            stats.hists.dotenv_parse_duration_ms.observe(nowMs() - t0);
            resolve({ entries, bytes });
        });
        readable.pipe(transform);
    });
}

async function maybeDecryptAndRead(file, decrypt) {
    // If file ends with .enc, decrypt first; else stream read.
    if (file.endsWith(".env.enc")) {
        // ensure decrypt options present
        if (!decrypt) throw err(CODES.DECRYPT_MISSING_KEY, "decrypt options required for .env.enc");
        // we need header salt to derive passphrase if used; read header once:
        const raw = await fsp.readFile(file);
        if (raw.length < 12) throw err(CODES.DECRYPT_FAIL, "Invalid .env.enc");
        // parse header length
        const hdrLen = raw.readUInt32BE(8);
        const header = JSON.parse(raw.slice(12, 12 + hdrLen).toString("utf8"));
        const opts = Object.assign({}, decrypt);
        if (header.salt && !opts.key && opts.passphrase) {
            opts.headerSaltHex = header.salt;
        }
        const plaintext = await decryptFile(file, opts);
        // feed plaintext through a transform to reuse parse pipeline (no disk write)
        return { text: plaintext };
    }
    return { stream: true };
}

async function parseFileToMap(file, opts) {
    if (!file) return { entries: [], map: {} };
    const exists = await fsp
        .access(file)
        .then(() => true)
        .catch(() => false);
    if (exists === false) return { entries: [], map: {} };

    const dec = await maybeDecryptAndRead(file, opts.decrypt);
    if (dec.text !== undefined) {
        // Parse in-memory
        const lines = dec.text.split(/\r\n|\n/);
        const state = { here: null, seenBOM: false, keyRegex: /[A-Za-z0-9_]+/ };
        const entries = [];
        for (let i = 0; i < lines.length; i++) {
            const rec = parseLine(lines[i], state);
            if (rec && rec.pending !== true && !rec.include) entries.push(rec);
        }
        const map = Object.create(null);
        for (const r of entries) map[r.key] = r.value;
        return { entries, map };
    }

    const { entries } = await readEnvFileStream(file, opts || {});
    const map = Object.create(null);
    for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (e.include) continue; // includes handled higher
        if (e.key) map[e.key] = e.value;
    }
    return { entries, map };
}

function apply(map, opts) {
    const strategy = (opts && opts.strategy) || "setOnly";
    const immutableEnv = opts && opts.immutableEnv !== undefined ? !!opts.immutableEnv : true;
    const prefix = opts && opts.prefix;
    const applied = {};
    const skipped = [];

    function matchPrefix(k) {
        if (!prefix) return true;
        if (prefix instanceof RegExp) return prefix.test(k) === true;
        if (typeof prefix === "string") return k.startsWith(prefix) === true;
        return true;
    }

    const keys = Object.keys(map);
    for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (matchPrefix(k) !== true) {
            skipped.push(k);
            continue;
        }
        const has = Object.prototype.hasOwnProperty.call(process.env, k);
        if (immutableEnv === true && has === true && strategy !== "override") {
            skipped.push(k);
            continue;
        }
        if (strategy === "ignore") {
            skipped.push(k);
            continue;
        }
        if (strategy === "setOnly" && has === true) {
            skipped.push(k);
            continue;
        }
        process.env[k] = map[k];
        applied[k] = map[k];
    }

    stats.counters.dotenv_vars_applied_total.inc(Object.keys(applied).length);
    return { applied, skipped };
}

async function loadIncludes(baseDir, entries, opts, seenSet, acc) {
    // Resolve # include lines deterministically; prevent loops and sandbox to baseDir if requested
    if (opts && opts.includeFiles !== true) return;
    const allowRoots = Array.isArray(opts.allowIncludeRoots) ? opts.allowIncludeRoots : [baseDir];

    function allowed(p) {
        for (let i = 0; i < allowRoots.length; i++) {
            const root = path.resolve(allowRoots[i]);
            if (path.resolve(p).startsWith(root)) return true;
        }
        return false;
    }

    for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (e && e.include) {
            const incPath = path.resolve(baseDir, e.include);
            if (allowed(incPath) !== true) throw err(CODES.INCLUDE_FORBIDDEN, `Include forbidden: ${incPath}`);
            const key = incPath;
            if (seenSet.has(key)) throw err(CODES.INCLUDE_LOOP, `Include loop: ${incPath}`);
            seenSet.add(key);
            const { entries: subEntries, map: sub } = await parseFileToMap(incPath, opts);
            Object.assign(acc, sub);
            await loadIncludes(path.dirname(incPath), subEntries, opts, seenSet, acc);
        }
    }
}

async function config(options) {
    const opts = options || {};
    const layers = Array.isArray(opts.layers) ? opts.layers : resolveDefaultLayers(opts.env);
    const result = { applied: {}, warnings: [], errors: [] };
    const explain = [];

    const aggregate = Object.create(null);

    // CLI/explicit map
    const explicitMap = opts.explicit && typeof opts.explicit === "object" ? opts.explicit : null;
    // defaults map
    const defaultsMap = opts.defaults && typeof opts.defaults === "object" ? opts.defaults : null;

    for (let i = 0; i < layers.length; i++) {
        const layer = layers[i];
        const strategy = layer.strategy || opts.strategy || "setOnly";
        const prefix = layer.prefix || opts.prefix;

        let map = Object.create(null);
        let entries = [];

        if (layer.path === ":explicit:" && explicitMap) {
            map = explicitMap;
        } else if (layer.path === ":process.env:") {
            // immutable env view – do not overwrite it, but it participates in expansion
            for (const k of Object.keys(process.env)) map[k] = process.env[k];
        } else if (layer.path === ":defaults:" && defaultsMap) {
            map = defaultsMap;
        } else {
            // normal file layer
            const fp = layer.path;
            const exists = await fsp
                .access(fp)
                .then(() => true)
                .catch(() => false);
            if (exists === true) {
                const { entries: es, map: m } = await parseFileToMap(fp, opts);
                entries = es;
                Object.assign(map, m);
                // includes
                const acc = Object.assign({}, map);
                try {
                    await loadIncludes(path.dirname(fp), entries, opts, new Set([fp]), acc);
                    map = acc;
                } catch (e) {
                    result.errors.push(e.message);
                }
            } else if (layer.required === true) {
                result.errors.push(`Required layer missing: ${fp}`);
            }
        }

        // optional expansion per layer input
        let toMerge = map;
        if (opts.expand) {
            const expandOpts = typeof opts.expand === "object" ? opts.expand : {};
            const expRes = doExpand(Object.assign({}, aggregate, map), expandOpts);
            stats.counters.dotenv_expands_total.inc(1);
            if (expRes.errors.length) result.errors.push(...expRes.errors);
            toMerge = {};
            for (const k of Object.keys(map)) toMerge[k] = expRes.env[k]; // preserve only layer keys
        }

        // Merge into aggregate with layer strategy
        const keys = Object.keys(toMerge);
        for (let j = 0; j < keys.length; j++) {
            const k = keys[j];
            const exists = Object.prototype.hasOwnProperty.call(aggregate, k);
            if (strategy === "ignore") continue;
            if (strategy === "setOnly" && exists === true) continue;
            aggregate[k] = toMerge[k];
        }

        explain.push({ layer: layer.path, strategy, keys: keys.length });
    }

    // Schema validation (typed result)
    let typed;
    if (opts.schema && typeof opts.schema.validate === "function") {
        const v = opts.schema.validate(aggregate);
        if (v.warnings.length) result.warnings.push(...v.warnings);
        if (v.errors.length) result.errors.push(...v.errors);
        if (v.valid === true) typed = v.typed;
    }

    // Final apply to process.env (single commit)
    const { applied, skipped } = apply(aggregate, {
        strategy: opts.strategy,
        immutableEnv: opts.immutableEnv !== undefined ? !!opts.immutableEnv : true,
        prefix: opts.prefix,
    });
    result.applied = applied;

    const masked = opts.redact ? maskConfig(applied, opts.redact) : maskConfig(applied, defaultPredicate);
    stats.explainPush({ when: Date.now(), explain, applied: Object.keys(applied).length, masked });
    return Object.assign(result, typed ? { typed } : {});
}

async function parse(input, opts) {
    const options = opts || {};
    const entries = [];
    const errors = [];
    function recToEntry(rec) {
        return { key: rec.key, value: rec.value, meta: Object.assign({ line: 0 }, rec.meta || {}) };
    }

    if (typeof input === "string" || Buffer.isBuffer(input)) {
        const text = String(input);
        const lines = text.split(/\r\n|\n/);
        const state = { here: null, seenBOM: false, keyRegex: /[A-Za-z0-9_]+/ };
        for (let i = 0; i < lines.length; i++) {
            try {
                const rec = parseLine(lines[i], state);
                if (rec && rec.pending !== true && !rec.include) entries.push(recToEntry(rec));
            } catch (e) {
                errors.push(e.message);
            }
        }
        return { entries, errors };
    }

    if (input && typeof input.pipe === "function") {
        const tr = new RawNodeDotenvTransform({ keyPattern: options.keyPattern, yieldEvery: 2500 });
        return await new Promise((resolve, reject) => {
            tr.on("data", (rec) => {
                if (rec && rec.key) entries.push(recToEntry(rec));
            });
            tr.on("error", (e) => {
                errors.push(e.message);
            });
            tr.on("end", () => resolve({ entries, errors }));
            input.pipe(tr);
        });
    }

    return { entries: [], errors: ["Unsupported input"] };
}

function expand(map, opts) {
    return doExpand(map, opts);
}

function statsSnapshot() {
    return stats.snapshot();
}

function explain() {
    return stats.snapshot().recentExplain;
}

function DotenvHooks(h) {
    return hooks(h);
}

function DotenvUse(plugin, opts) {
    return use(plugin, opts);
}

function watch(paths, opts) {
    return watchImpl(paths, opts, async () => {
        const oldEnv = Object.assign({}, process.env);
        const res = await config({
            layers: "default" === (opts && opts.layers) ? undefined : opts && opts.layers,
            env: opts && opts.env,
            expand: opts && opts.expand,
            schema: opts && opts.schema,
            prefix: opts && opts.prefix,
            strategy: opts && opts.strategy,
            immutableEnv: opts && opts.immutableEnv !== undefined ? !!opts.immutableEnv : true,
            includeFiles: opts && opts.includeFiles,
            decrypt: opts && opts.decrypt,
            defaults: opts && opts.defaults,
            redact: opts && opts.redact,
        });
        const newEnv = Object.assign({}, process.env);
        stats.counters.dotenv_reload_total.inc(1);
        return { oldEnv, newEnv, res };
    });
}

export default {
    RawNodeDotenvTransform,
    Dotenv: {
        config,
        parse,
        expand,
        apply,
        defineSchema,
        watch,
        hooks: DotenvHooks,
        use: DotenvUse,
        stats: statsSnapshot,
        explain,
    },
};
