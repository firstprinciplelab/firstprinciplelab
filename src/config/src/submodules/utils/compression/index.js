"use strict";
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import Z from "zlib";
import dict from "./compression.dict.js";
import hooksApi from "./hooks/index.js";
import { PassThrough, Writable } from "stream";
import { encodeStream, decodeStream, runPipeline, pipeToReadable, byteCounter, DEFAULT_DETERMINISTIC_GZIP } from "./compression.stream.js";
import { compressBuffer, decompressBuffer } from "./compression.buffer.js";
import { chooseCodec } from "./compression.auto.js";
import { OversizeError, DictionaryNotFoundError, CodecError } from "./errors/index.js";


// src/submodules/utils/compression/index.js
// moved import for fs// moved import for fsp// moved import for path// moved import for Z// moved import for { PassThrough, Writable }
// moved import for { encodeStream, decodeStream, runPipeline, pipeToReadable, byteCounter, DEFAULT_DETERMINISTIC_GZIP }// moved import for { compressBuffer, decompressBuffer }// moved import for { chooseCodec }// moved import for dict// moved import for hooksApi// moved import for { OversizeError, DictionaryNotFoundError, CodecError }

const constants = {
    Z_BEST_SPEED: Z.constants.Z_BEST_SPEED,
    Z_BEST_COMPRESSION: Z.constants.Z_BEST_COMPRESSION,
    Z_DEFAULT_COMPRESSION: Z.constants.Z_DEFAULT_COMPRESSION,
    Z_NO_COMPRESSION: Z.constants.Z_NO_COMPRESSION,
    Z_SYNC_FLUSH: Z.constants.Z_SYNC_FLUSH,
    BROTLI_PARAM_QUALITY: Z.constants.BROTLI_PARAM_QUALITY,
    BROTLI_PARAM_MODE: Z.constants.BROTLI_PARAM_MODE,
    BROTLI_MODE_TEXT: Z.constants.BROTLI_MODE_TEXT,
    BROTLI_MODE_GENERIC: Z.constants.BROTLI_MODE_GENERIC,
    BROTLI_PARAM_LGWIN: Z.constants.BROTLI_PARAM_LGWIN,
    BROTLI_PARAM_LGBLOCK: Z.constants.BROTLI_PARAM_LGBLOCK,
};

function isCompressedExt(filename) {
    const lower = String(filename || "").toLowerCase();
    if (lower.endsWith(".gz")) return { algo: "gzip" };
    if (lower.endsWith(".br")) return { algo: "br" };
    if (lower.endsWith(".deflate") || lower.endsWith(".zz")) return { algo: "deflate" };
    if (lower.endsWith(".deflateraw") || lower.endsWith(".deflateraw.zz")) return { algo: "deflateraw" };
    return { algo: null };
}

async function detectGzipMagic(filePath) {
    let fh = null;
    try {
        fh = await fsp.open(filePath, "r");
        const { buffer, bytesRead } = await fh.read(Buffer.alloc(2), 0, 2, 0);
        if (bytesRead === 2 && buffer[0] === 0x1f && buffer[1] === 0x8b) return true;
        return false;
    } finally {
        if (fh) await fh.close();
    }
}

function stableStringify(value, space) {
    // Deterministic JSON stringify: lexicographically sort object keys.
    const seen = new WeakSet();
    function _stringify(v) {
        if (v === null) return "null";
        const t = typeof v;
        if (t === "number") return isFinite(v) ? String(v) : "null";
        if (t === "boolean") return v === true ? "true" : "false";
        if (t === "string") return JSON.stringify(v);
        if (t === "object") {
            if (seen.has(v) === true) return "null";
            seen.add(v);
            if (Array.isArray(v) === true) {
                const arr = new Array(v.length);
                for (let i = 0; i < v.length; i += 1) arr[i] = _stringify(v[i]);
                return "[" + arr.join(",") + "]";
            }
            const keys = Object.keys(v).sort();
            const parts = [];
            for (let i = 0; i < keys.length; i += 1) {
                const k = keys[i];
                const val = _stringify(v[k]);
                if (val !== undefined) {
                    parts.push(JSON.stringify(k) + ":" + val);
                }
            }
            return "{" + parts.join(",") + "}";
        }
        return undefined;
    }
    const s = _stringify(value);
    if (typeof space === "number" && space > 0) {
        // naive pretty-print reparse for convenience off hot path
        return JSON.stringify(JSON.parse(s), null, space);
    }
    return s;
}

function stripJSONC(input) {
    // Minimal JSONC stripper: remove // and /* */ outside strings.
    const src = String(input);
    let out = "";
    let inStr = false;
    let esc = false;
    for (let i = 0; i < src.length; i += 1) {
        const c = src[i];
        if (inStr === true) {
            out += c;
            if (esc === true) {
                esc = false;
            } else if (c === "\\") {
                esc = true;
            } else if (c === '"') {
                inStr = false;
            }
            continue;
        }
        if (c === '"') {
            inStr = true;
            out += c;
            continue;
        }
        const c2 = i + 1 < src.length ? src[i + 1] : "";
        // line comment
        if (c === "/" && c2 === "/") {
            i += 2;
            while (i < src.length && src[i] !== "\n") i += 1;
            out += "\n";
            continue;
        }
        // block comment
        if (c === "/" && c2 === "*") {
            i += 2;
            while (i + 1 < src.length && !(src[i] === "*" && src[i + 1] === "/")) i += 1;
            i += 1;
            continue;
        }
        out += c;
    }
    return out;
}

function hooks(h) {
    hooksApi.registerHooks(h);
    return module.exports;
}
function use(plugin, opts) {
    hooksApi.use(plugin, opts);
    return module.exports;
}

async function compressFile(src, dst, opts) {
    const o = opts || {};
    const st = await fsp.stat(src);
    const bytesIn = st.size;
    const maxIn = typeof o.maxInputBytes === "number" ? o.maxInputBytes : Infinity;
    if (bytesIn > maxIn) throw new OversizeError("Input exceeds maxInputBytes", { limit: maxIn, size: bytesIn, direction: "input" });

    let algo = typeof o.algo === "string" ? o.algo : "auto";
    let encOpts = {};
    if (algo === "auto") {
        const picked = chooseCodec({ filename: src, sizeBytes: bytesIn, goal: o.goal });
        algo = picked.algo;
        if (algo === "gzip" && typeof picked.level === "number") encOpts.level = picked.level;
        if (algo === "br" && picked.brotliParams) encOpts.brotli = picked.brotliParams;
    }
    // NDJSON convenience: flush-friendly gzip
    if (o.ndjson === true && algo === "gzip") {
        encOpts.gzip = { flush: Z.constants.Z_SYNC_FLUSH, finishFlush: Z.constants.Z_SYNC_FLUSH };
    }

    // Hooks: beforeCompress
    hooksApi.emit("beforeCompress", { src: src, dst: dst, algo: algo, bytesIn: bytesIn, opts: o });

    // For tiny inputs, do buffer path to enable minGain check cheaply.
    const smallTextThreshold = 1536;
    const minGain = typeof o.minGain === "number" ? o.minGain : 0.04;

    if (bytesIn <= smallTextThreshold) {
        const inputBuf = await fsp.readFile(src);
        const outBuf = await compressBuffer(inputBuf, Object.assign({ algo: algo, deterministic: true }, encOpts, { signal: o.signal, deadlineMs: o.deadlineMs }));
        const gain = 1 - outBuf.length / inputBuf.length;
        if (gain < minGain && o.allowSkip !== false) {
            // skip compression; identity write
            await fsp.copyFile(src, dst);
            if (o.fsync === true) await fsyncFile(dst);
            hooksApi.emit("onSkip", { reason: "minGain", src: src, dst: dst, bytesIn: inputBuf.length, bytesOut: inputBuf.length });
            hooksApi.emit("afterCompress", { src: src, dst: dst, algo: "identity", bytesIn: inputBuf.length, bytesOut: inputBuf.length, ratio: 0 });
            return { bytesIn: inputBuf.length, bytesOut: inputBuf.length, ratio: 0, algo: "identity" };
        }
        await fsp.writeFile(dst, outBuf);
        if (o.fsync === true) await fsyncFile(dst);
        const ratio = 1 - outBuf.length / inputBuf.length;
        hooksApi.emit("afterCompress", { src: src, dst: dst, algo: algo, bytesIn: inputBuf.length, bytesOut: outBuf.length, ratio: ratio });
        return { bytesIn: inputBuf.length, bytesOut: outBuf.length, ratio: ratio, algo: algo };
    }

    // Streaming path with temp file to enable skip-on-minGain for auto if requested.
    const dir = path.dirname(dst);
    const base = path.basename(dst);
    const tmp = path.join(dir, "." + base + ".tmp-" + String(process.pid) + "-" + String(Date.now()));

    const rs = fs.createReadStream(src);
    const enc = encodeStream(Object.assign({ algo: algo, deterministic: true }, encOpts));
    const outCounter = byteCounter();
    const ws = fs.createWriteStream(tmp);

    try {
        await runPipeline([rs, enc, outCounter.stream, ws], { signal: o.signal, deadlineMs: o.deadlineMs });

        const bytesOut = outCounter.value;
        const ratio = 1 - bytesOut / bytesIn;

        if (algo !== "identity" && ratio < minGain && o.allowSkip !== false) {
            // skip: copy identity and remove tmp
            await safeUnlink(tmp);
            await fsp.copyFile(src, dst);
            if (o.fsync === true) await fsyncFile(dst);
            hooksApi.emit("onSkip", { reason: "minGain", src: src, dst: dst, bytesIn: bytesIn, bytesOut: bytesIn });
            hooksApi.emit("afterCompress", { src: src, dst: dst, algo: "identity", bytesIn: bytesIn, bytesOut: bytesIn, ratio: 0 });
            return { bytesIn: bytesIn, bytesOut: bytesIn, ratio: 0, algo: "identity" };
        }

        await fsp.rename(tmp, dst);
        if (o.fsync === true) await fsyncFile(dst);
        hooksApi.emit("afterCompress", { src: src, dst: dst, algo: algo, bytesIn: bytesIn, bytesOut: bytesOut, ratio: ratio });
        return { bytesIn: bytesIn, bytesOut: bytesOut, ratio: ratio, algo: algo };
    } catch (err) {
        hooksApi.emit("onError", err, { op: "compressFile", src: src, dst: dst, algo: algo });
        await safeUnlink(tmp);
        throw err;
    }
}

async function decompressFile(src, dst, opts) {
    const o = opts || {};
    let algo = typeof o.algo === "string" ? o.algo : null;
    if (algo === null) {
        const ex = isCompressedExt(src);
        algo = ex.algo;
        if (algo === null) {
            // allow gzip magic as extra safety
            const isGz = await detectGzipMagic(src);
            algo = isGz === true ? "gzip" : null;
        }
    }
    if (algo === null) throw new CodecError("Unknown compressed format for " + String(src), { algo: "auto" });

    const st = await fsp.stat(src);
    const bytesIn = st.size;
    const maxIn = typeof o.maxInputBytes === "number" ? o.maxInputBytes : Infinity;
    if (bytesIn > maxIn) throw new OversizeError("Input exceeds maxInputBytes", { limit: maxIn, size: bytesIn, direction: "input" });

    let dictOpt = o.dict;
    if ((algo === "deflate" || algo === "deflateraw") && !dictOpt) {
        // try sidecar meta
        const meta = await readSidecarMeta(src);
        if (meta && meta.dict && typeof meta.dict.name === "string" && typeof meta.dict.version === "number") {
            dictOpt = meta.dict;
        }
        if (!dictOpt && o.allowUnknownDict !== true) {
            throw new DictionaryNotFoundError(meta && meta.dict ? meta.dict.name : "unknown", meta && meta.dict ? meta.dict.version : -1);
        }
    }

    hooksApi.emit("beforeDecompress", { src: src, dst: dst, algo: algo, bytesIn: bytesIn, opts: o });

    const rs = fs.createReadStream(src);
    const dec = decodeStream({ algo: algo, dict: dictOpt });
    const outCounter = byteCounter();
    const ws = fs.createWriteStream(dst);

    try {
        await runPipeline([rs, dec, outCounter.stream, ws], { signal: o.signal, deadlineMs: o.deadlineMs });
        const bytesOut = outCounter.value;
        hooksApi.emit("afterDecompress", { src: src, dst: dst, algo: algo, bytesIn: bytesIn, bytesOut: bytesOut });
        if (o.fsync === true) await fsyncFile(dst);
        return { bytesIn: bytesIn, bytesOut: bytesOut, algo: algo };
    } catch (err) {
        hooksApi.emit("onError", err, { op: "decompressFile", src: src, dst: dst, algo: algo });
        throw err;
    }
}

async function openReadStream(filePath, opts) {
    const o = opts || {};
    let algo = typeof o.algo === "string" ? o.algo : null;
    if (algo === null) {
        const ex = isCompressedExt(filePath);
        algo = ex.algo;
        if (algo === null) {
            const isGz = await detectGzipMagic(filePath);
            if (isGz === true) algo = "gzip";
        }
    }
    if (algo === null) {
        // identity
        return fs.createReadStream(filePath, { highWaterMark: o.highWaterMark });
    }
    let dictOpt = o.dict;
    if ((algo === "deflate" || algo === "deflateraw") && !dictOpt) {
        const meta = await readSidecarMeta(filePath);
        if (meta && meta.dict && typeof meta.dict.name === "string" && typeof meta.dict.version === "number") {
            dictOpt = meta.dict;
        } else if (o.allowUnknownDict !== true) {
            throw new DictionaryNotFoundError(meta && meta.dict ? meta.dict.name : "unknown", meta && meta.dict ? meta.dict.version : -1);
        }
    }
    const rs = fs.createReadStream(filePath, { highWaterMark: o.highWaterMark });
    const dec = decodeStream({ algo: algo, dict: dictOpt, highWaterMark: o.highWaterMark });
    return pipeToReadable(rs, [dec], { signal: o.signal, deadlineMs: o.deadlineMs });
}

async function saveWithCompression(dstPath, input, opts) {
    const o = opts || {};
    const algo = typeof o.algo === "string" ? o.algo : "auto";
    const overwrite = o.overwrite !== false;
    if (overwrite === false) {
        try {
            const st = await fsp.stat(dstPath);
            if (st && st.isFile()) throw new Error("Destination exists: " + String(dstPath));
        } catch (_e) {
            /* ignore if not exists */
        }
    }

    let writeSidecar = null;
    if (algo === "deflate" || algo === "deflateraw") {
        if (o.dict && typeof o.dict === "object" && typeof o.dict.name === "string" && typeof o.dict.version === "number") {
            writeSidecar = { dict: { name: o.dict.name, version: o.dict.version } };
        }
    }

    // Buffer or string input
    if (Buffer.isBuffer(input) === true || typeof input === "string") {
        const buf = Buffer.isBuffer(input) === true ? input : Buffer.from(input);
        const out = await compressBuffer(buf, { algo: algo, level: o.level, brotli: o.brotli, dict: o.dict, signal: o.signal, deadlineMs: o.deadlineMs, deterministic: true });
        await fsp.writeFile(dstPath, out);
        if (o.fsync === true) await fsyncFile(dstPath);
        if (writeSidecar) await writeSidecarMeta(dstPath, writeSidecar);
        return { bytesIn: buf.length, bytesOut: out.length, ratio: 1 - out.length / buf.length, algo: algo === "auto" ? chooseCodec({ filename: dstPath, sizeBytes: buf.length, goal: o.goal }).algo : algo };
    }

    // Readable input
    if (input && typeof input.pipe === "function") {
        const enc = encodeStream({ algo: algo, level: o.level, brotli: o.brotli, dict: o.dict });
        const outCounter = byteCounter();
        const ws = fs.createWriteStream(dstPath);
        try {
            await runPipeline([input, enc, outCounter.stream, ws], { signal: o.signal, deadlineMs: o.deadlineMs });
            if (o.fsync === true) await fsyncFile(dstPath);
            if (writeSidecar) await writeSidecarMeta(dstPath, writeSidecar);
            const bytesOut = outCounter.value;
            hooksApi.emit("afterCompress", { dst: dstPath, algo: algo, bytesIn: NaN, bytesOut: bytesOut, ratio: NaN });
            return { bytesIn: NaN, bytesOut: bytesOut, ratio: NaN, algo: algo };
        } catch (err) {
            hooksApi.emit("onError", err, { op: "saveWithCompression", dst: dstPath, algo: algo });
            throw err;
        }
    }

    // Treat input as source path
    if (typeof input === "undefined" || input === null) throw new TypeError("saveWithCompression: input is required");
    return await compressFile(String(input), dstPath, o);
}

async function compressJSON(objOrString, opts) {
    const o = opts || {};
    const stable = o.stable !== false; // default true
    let str;
    if (typeof objOrString === "string") {
        str = objOrString;
    } else {
        str = stable === true ? stableStringify(objOrString, o.space) : JSON.stringify(objOrString, null, o.space || 0);
    }
    const buf = Buffer.from(str);
    return await compressBuffer(buf, {
        algo: o.algo || "auto",
        level: o.level,
        brotli: o.brotli,
        dict: o.dict,
        signal: o.signal,
        deadlineMs: o.deadlineMs,
        deterministic: true,
        isJSON: true,
        filename: o.filename,
        goal: o.goal,
        maxInputBytes: o.maxInputBytes,
        maxOutputBytes: o.maxOutputBytes,
    });
}

async function decompressJSON(buf, opts) {
    const o = opts || {};
    const out = await decompressBuffer(buf, { algo: o.algo || "auto", dict: o.dict, signal: o.signal, deadlineMs: o.deadlineMs });
    const str = out.toString("utf8");
    const src = o.jsoncStrip === true ? stripJSONC(str) : str;
    return JSON.parse(src);
}

async function compressNDJSONStream(readable, opts) {
    const o = opts || {};
    const algo = typeof o.algo === "string" ? o.algo : "gzip";
    const enc = encodeStream({ algo: algo, level: o.level, gzip: { flush: Z.constants.Z_SYNC_FLUSH, finishFlush: Z.constants.Z_SYNC_FLUSH } });
    const inCounter = byteCounter();
    const outCounter = byteCounter();

    let sink;
    if (typeof o.dst === "string") {
        sink = fs.createWriteStream(o.dst);
    } else if (o.dst && typeof o.dst.write === "function") {
        sink = o.dst;
    } else {
        // /dev/null-like sink that counts bytes without storing
        sink = new Writable({
            write(chunk, enc, cb) {
                cb();
            },
        });
    }

    try {
        await runPipeline([readable, inCounter.stream, enc, outCounter.stream, sink], { signal: o.signal, deadlineMs: o.deadlineMs });
        const bytesIn = inCounter.value;
        const bytesOut = outCounter.value;
        const ratio = bytesIn > 0 ? 1 - bytesOut / bytesIn : 0;
        hooksApi.emit("afterCompress", { algo: algo, bytesIn: bytesIn, bytesOut: bytesOut, ratio: ratio, kind: "ndjson" });
        return { bytesIn: bytesIn, bytesOut: bytesOut, ratio: ratio, algo: algo };
    } catch (err) {
        hooksApi.emit("onError", err, { op: "compressNDJSONStream", algo: algo });
        throw err;
    }
}

function registerDictionary(name, version, buffer) {
    dict.registerDictionary(name, version, buffer);
}
function getDictionary(name, version) {
    return dict.getDictionary(name, version);
}
function listDictionaries() {
    return dict.listDictionaries();
}

async function readSidecarMeta(fp) {
    try {
        const metaPath = fp + ".meta";
        const raw = await fsp.readFile(metaPath, "utf8");
        return JSON.parse(raw);
    } catch (_e) {
        return null;
    }
}

async function writeSidecarMeta(fp, meta) {
    try {
        await fsp.writeFile(fp + ".meta", JSON.stringify(meta), "utf8");
    } catch (_e) {
        /* ignore */
    }
}

async function fsyncFile(fp) {
    let fh = null;
    try {
        fh = await fsp.open(fp, "r+");
        await fh.sync();
    } finally {
        if (fh) await fh.close();
    }
}

async function safeUnlink(fp) {
    try {
        await fsp.unlink(fp);
    } catch (_e) {
        /* ignore */
    }
}

export default {
    // Codec factories (Transform streams)
    encodeStream, // (opts) => Transform
    decodeStream, // (opts) => Transform

    // File ↔ file helpers
    compressFile, // (src, dst, opts)
    decompressFile, // (src, dst, opts)

    // Buffer helpers
    compressBuffer, // (buf, opts)
    decompressBuffer, // (buf, opts)

    // Convenience for config JSON / NDJSON
    compressJSON, // (objOrString, opts)
    decompressJSON, // (buf, opts)
    compressNDJSONStream, // (readable, opts)

    // Transparent open/save for /config
    openReadStream, // (path, { signal })
    saveWithCompression, // (path, input, opts)

    // Dictionaries
    registerDictionary, // (name, version, buffer)
    getDictionary, // (name, version)
    listDictionaries, // ()

    // Hooks & plugins
    hooks, // (h) => this
    use, // (plugin, { order }) => this

    // Utilities & constants
    chooseCodec, // (meta) => { algo, ... }
    isCompressedExt, // (filename) => { algo|null }
    constants, // zlib.constants subset

    // Expose errors for callers if needed
    errors: {
        OversizeError,
        DictionaryNotFoundError,
        CodecError,
    },
};


