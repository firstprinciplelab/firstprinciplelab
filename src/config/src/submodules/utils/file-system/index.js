"use strict";
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import os from "os";
import crypto from "crypto";
import * as __ns__queues_js from "../queues.js";
import { Readable } from "stream";
import { stripJSONC, parseJSON } from "../json.js";
import { err } from "../errors.js";
import { watchFiles, watchDir } from "../watch.js";
import { resolveWithin, assertSafeName } from "../path.js";


// src/submodules/utils/file-system/index.js

/**
 * @file FileSystemUtils — fast, safe, extensible FS helpers (CommonJS; Node core only)
 */
// moved import for fs// moved import for fsp// moved import for path// moved import for os// moved import for crypto// moved import for { Readable }

// reuse utils// moved import for { stripJSONC, parseJSON }// moved import for { err }// moved import for { watchFiles, watchDir }
const _createIOQueue = __ns__queues_js.createIOQueue;// moved import for { resolveWithin, assertSafeName }

// ---------- JSDoc typedefs ----------
/**
 * @typedef {Object} ReadFileOpts
 * @property {AbortSignal} [signal]
 * @property {number} [maxBytes]
 * @property {boolean} [normalizeEol]
 */

/**
 * @typedef {Object} ScanOpts
 * @property {number} [depth]
 * @property {boolean} [followSymlinks=false]
 * @property {boolean} [includeHidden=false]
 * @property {number} [yieldInterval=8]
 * @property {number} [maxEntries]
 * @property {number} [maxBytes]
 */

/**
 * @typedef {Object} WriteAtomicOpts
 * @property {number} [mode=0o600]
 * @property {string} [tmpSuffix='.tmp']
 * @property {boolean} [fsync=true]
 */

// ---------- Hooks / Plugins ----------
function createHooks() {
    const names = ["beforeRead", "afterRead", "beforeWrite", "afterWrite", "beforeScan", "afterScan", "beforeWatch", "afterWatch", "onBackpressure", "onDrop", "onError"];
    const bag = Object.create(null);
    for (let i = 0; i < names.length; i += 1) bag[names[i]] = [];
    function on(name, fn) {
        if (bag[name] === undefined) return;
        if (typeof fn === "function") bag[name].push(fn);
    }
    async function run(name) {
        const list = bag[name];
        if (!list || list.length === 0) return;
        const args = Array.prototype.slice.call(arguments, 1);
        for (let i = 0; i < list.length; i += 1) {
            try {
                const r = list[i].apply(null, args);
                if (r && typeof r.then === "function") {
                    await r;
                }
            } catch (e) {
                if (name !== "onError" && bag.onError && bag.onError.length > 0) {
                    for (let j = 0; j < bag.onError.length; j += 1) {
                        try {
                            const rr = bag.onError[j](e, name, args);
                            if (rr && typeof rr.then === "function") {
                                await rr;
                            }
                        } catch (_) {}
                    }
                }
            }
        }
    }
    return { on, run, _bag: bag };
}

/**
 * Register a plugin with hook methods matching hook names.
 * @param {{on:Function, run:Function, _bag?:Record<string,Function[]>}} hooks
 * @param {Object} plugin
 * @param {{order?:number}} [opts]
 */
function use(hooks, plugin, opts) {
    if (!hooks || typeof hooks.on !== "function") return;
    const order = opts && typeof opts.order === "number" ? opts.order : 0;
    const names = Object.keys(hooks._bag || {});
    for (let i = 0; i < names.length; i += 1) {
        const n = names[i];
        if (typeof plugin[n] === "function") {
            // maintain order by pushing; consumer can create multiple hook registries to control order
            hooks.on(n, plugin[n].bind(plugin, { order }));
        }
    }
}

// ---------- Path sandboxing ----------
async function safeJoin(root, rel) {
    return resolveWithin(root, rel, { allowSymlink: false });
}

async function isWithinRoot(root, p) {
    try {
        const rootReal = await fsp.realpath(root);
        const abs = path.isAbsolute(p) === true ? p : path.resolve(rootReal, p);
        try {
            const fin = await fsp.realpath(abs);
            return fin === rootReal || fin.startsWith(rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep);
        } catch {
            return abs === rootReal || abs.startsWith(rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep);
        }
    } catch {
        return false;
    }
}

// ---------- Helpers ----------
function _stripBOM(s) {
    if (s.charCodeAt(0) === 0xfeff) return s.slice(1);
    return s;
}
function _normEOL(s) {
    return s.replace(/\r\n/g, "\n");
}
function _shouldHide(name, includeHidden) {
    return includeHidden === false && name.startsWith(".") === true;
}
function _yield() {
    return new Promise((resolve) => setImmediate(resolve));
}

// ---------- Streaming I/O ----------
/**
 * @param {string} p
 * @param {ReadFileOpts} [opts]
 */
async function readFileUTF8(p, opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    const signal = options.signal || undefined;
    const maxBytes = Number.isFinite(options.maxBytes) ? options.maxBytes : 8 * 1024 * 1024;
    const normalizeEol = options.normalizeEol === true;

    const st = await fsp.stat(p, { signal }).catch((e) => {
        throw err("ERR_IO_STAT", "Cannot stat file", { path: p, message: e.message });
    });
    if (st.size > maxBytes) throw err("ERR_IO_MAX_BYTES", "File too large", { path: p, size: st.size, maxBytes });

    let text = await fsp.readFile(p, { encoding: "utf8", signal });
    text = _stripBOM(text);
    if (normalizeEol === true) text = _normEOL(text);
    return text;
}

/**
 * @param {string} p
 * @param {{jsonc?:boolean, maxBytes?:number, signal?:AbortSignal}} [opts]
 */
async function readJSON(p, opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    const hooks = readJSON.hooks || null;
    if (hooks) await hooks.run("beforeRead", p);
    const src = await readFileUTF8(p, { signal: options.signal, maxBytes: options.maxBytes });
    if (hooks) await hooks.run("afterRead", p, Buffer.byteLength(src, "utf8"));
    const s = options.jsonc === true ? stripJSONC(src) : src;
    try {
        return parseJSON(s, { jsonc: false });
    } catch (e) {
        throw err("ERR_JSON_PARSE", e.message, { file: p, line: e.meta && e.meta.line, col: e.meta && e.meta.col });
    }
}

/**
 * Stream NDJSON; respects back-pressure by pausing on async onItem.
 * @param {string} p
 * @param {{signal?:AbortSignal, onItem:(obj:any)=>any}} opts
 */
async function readNDJSON(p, opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    if (typeof options.onItem !== "function") throw err("ERR_NDJSON_CB", "readNDJSON requires onItem callback");

    const hooks = readNDJSON.hooks || null;
    if (hooks) await hooks.run("beforeRead", p);

    const stream = fs.createReadStream(p, { encoding: "utf8", highWaterMark: 64 * 1024, signal: options.signal });
    let buf = "";
    let bytes = 0;

    return new Promise((resolve, reject) => {
        const onData = async (chunk) => {
            bytes += Buffer.byteLength(chunk, "utf8");
            buf += chunk;
            let idx;
            try {
                while ((idx = buf.indexOf("\n")) !== -1) {
                    const line = buf.slice(0, idx);
                    buf = buf.slice(idx + 1);
                    const t = line.trim();
                    if (t === "") continue;
                    let obj;
                    try {
                        obj = JSON.parse(t);
                    } catch (e) {
                        reject(err("ERR_NDJSON_PARSE", "Invalid NDJSON line", { file: p, message: e.message }));
                        return;
                    }
                    const res = options.onItem(obj);
                    if (res && typeof res.then === "function") {
                        // back-pressure: pause stream until consumer resolves
                        stream.pause();
                        if (hooks) await hooks.run("onBackpressure", { file: p });
                        try {
                            await res;
                        } catch (e) {
                            reject(e);
                            return;
                        }
                        stream.resume();
                    }
                }
            } catch (e) {
                reject(e);
            }
        };

        stream.on("data", (chunk) => {
            onData(chunk);
        });
        stream.on("error", (e) => reject(err("ERR_IO_STREAM", "Read stream failed", { path: p, message: e.message })));
        stream.on("end", async () => {
            // process remainder
            const t = buf.trim();
            if (t !== "") {
                try {
                    const obj = JSON.parse(t);
                    const r = options.onItem(obj);
                    if (r && typeof r.then === "function") {
                        try {
                            await r;
                        } catch (e) {
                            reject(e);
                            return;
                        }
                    }
                } catch (e) {
                    reject(err("ERR_NDJSON_PARSE", "Invalid NDJSON line (tail)", { file: p, message: e.message }));
                    return;
                }
            }
            if (hooks) await hooks.run("afterRead", p, bytes);
            resolve();
        });
    });
}

/**
 * Atomic write (string|Buffer|Readable). Ensures fsync before rename.
 * @param {string} p
 * @param {string|Buffer|Readable} data
 * @param {WriteAtomicOpts} [opts]
 */
async function writeFileAtomic(p, data, opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    const tmpSuffix = typeof options.tmpSuffix === "string" ? options.tmpSuffix : ".tmp";
    const mode = Number.isInteger(options.mode) ? options.mode : 0o600;
    const doFsync = options.fsync !== false;

    const dir = path.dirname(p);
    const base = path.basename(p);
    const tmp = path.join(dir, base + tmpSuffix);

    const hooks = writeFileAtomic.hooks || null;
    if (hooks) await hooks.run("beforeWrite", p);

    let fh;
    try {
        fh = await fsp.open(tmp, "w", mode);
        if (data && typeof data.pipe === "function") {
            await new Promise((resolve, reject) => {
                const ws = fh.createWriteStream();
                data.pipe(ws);
                ws.on("error", reject);
                ws.on("finish", resolve);
            });
        } else if (typeof data === "string") {
            await fh.writeFile(data, { encoding: "utf8" });
        } else if (Buffer.isBuffer(data) === true) {
            await fh.writeFile(data);
        } else {
            await fh.writeFile(String(data), { encoding: "utf8" });
        }
        if (doFsync === true) {
            await fh.sync();
        }
    } catch (e) {
        if (fh) {
            try {
                await fh.close();
            } catch (_) {}
        }
        throw err("ERR_IO_WRITE", "Failed to write temp file", { temp: tmp, message: e.message });
    } finally {
        if (fh) {
            try {
                await fh.close();
            } catch (_) {}
        }
    }

    try {
        await fsp.rename(tmp, p);
        // fsync containing dir for durability
        if (doFsync === true) {
            const dh = await fsp.open(dir, "r");
            try {
                await dh.sync();
            } finally {
                await dh.close();
            }
        }
    } catch (e) {
        throw err("ERR_IO_RENAME", "Failed to rename temp file atomically", { temp: tmp, path: p, message: e.message });
    }

    if (hooks) await hooks.run("afterWrite", p, null);
    return true;
}

/**
 * Short-circuit identical content via SHA-256 to avoid churn.
 * @param {string} p
 * @param {string|Buffer} body
 * @param {{hash?:string, maxBytes?:number}} [cfg]
 */
async function writeIfChanged(p, body, cfg) {
    const algo = cfg && typeof cfg.hash === "string" ? cfg.hash : "sha256";
    const nextHash = typeof body === "string" || Buffer.isBuffer(body) === true ? crypto.createHash(algo).update(body).digest("hex") : crypto.createHash(algo).update(String(body)).digest("hex");
    let currHash = null;
    try {
        currHash = await sha256File(p, { algo, maxBytes: cfg && cfg.maxBytes });
    } catch (_) {}
    if (currHash === nextHash) return { wrote: false, hash: nextHash };
    await writeFileAtomic(p, body, {});
    return { wrote: true, hash: nextHash };
}

// ---------- Miniglob ----------
function compileMiniGlob(pattern) {
    if (typeof pattern !== "string" || pattern.length === 0) {
        // match everything
        return () => true;
    }
    const posix = pattern.replace(/\\/g, "/");
    const brace = posix.replace(/{([^}]+)}/g, (_, group) => {
        return (
            "(" +
            group
                .split(",")
                .map((s) => s)
                .join("|") +
            ")"
        );
    });
    let re = "^";
    for (let i = 0; i < brace.length; i += 1) {
        const ch = brace[i];
        if (ch === "*") {
            if (brace[i + 1] === "*") {
                // **
                // collapse multiple *s
                while (brace[i + 1] === "*") i += 1;
                // ** followed by / -> match any path segments (including none)
                if (brace[i + 1] === "/") {
                    i += 1;
                    re += "(?:.*\\/)?";
                } else re += ".*";
            } else {
                re += "[^/]*";
            }
            continue;
        }
        if (ch === "?") {
            re += "[^/]";
            continue;
        }
        // do not escape (|) which may come from {a,b} expansion
        if (ch === "(" || ch === ")" || ch === "|") {
            re += ch;
            continue;
        }
        // escape regex specials
        if (/[.+^$[\]\\]/.test(ch) === true) {
            re += "\\" + ch;
            continue;
        }
        if (ch === "/") {
            re += "/";
            continue;
        }
        re += ch;
    }
    re += "$";
    return new RegExp(re);
}

// ---------- Directory scanning & snapshot ----------
/**
 * Async iterator over directory entries with miniglob support.
 * @param {string} root
 * @param {string} [pattern]
 * @param {ScanOpts} [opts]
 */
async function* scanDir(root, pattern, opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    const depthMax = Number.isInteger(options.depth) ? options.depth : Infinity;
    const followSymlinks = options.followSymlinks === true;
    const includeHidden = options.includeHidden === true;
    const yieldInterval = Number.isInteger(options.yieldInterval) ? options.yieldInterval : 8;
    const maxEntries = Number.isInteger(options.maxEntries) ? options.maxEntries : Infinity;

    const hooks = scanDir.hooks || null;
    if (hooks) await hooks.run("beforeScan", root);

    const rootReal = await fsp.realpath(root);
    const match = compileMiniGlob(typeof pattern === "string" ? pattern : "");
    const stack = [{ dir: rootReal, depth: 0, rel: "" }];
    let yielded = 0;
    let count = 0;

    while (stack.length > 0) {
        const cur = stack.pop();
        let names;
        try {
            names = await fsp.readdir(cur.dir, { withFileTypes: true });
        } catch (e) {
            continue;
        }
        for (let i = 0; i < names.length; i += 1) {
            const dirent = names[i];
            const name = dirent.name;
            if (_shouldHide(name, includeHidden) === true) continue;
            const abs = path.join(cur.dir, name);
            const rel = cur.rel ? cur.rel + "/" + name : name;

            let lst;
            try {
                lst = await fsp.lstat(abs);
            } catch {
                continue;
            }

            if (lst.isSymbolicLink() === true) {
                if (followSymlinks === false) continue;
                let real;
                try {
                    real = await fsp.realpath(abs);
                } catch {
                    continue;
                }
                if (!real.startsWith(rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep)) continue;
            }

            if (lst.isDirectory() === true) {
                if (cur.depth < depthMax) stack.push({ dir: abs, depth: cur.depth + 1, rel });
            } else if (lst.isFile() === true) {
                const posixRel = rel.replace(/\\/g, "/");
                if (match(posixRel) === true) {
                    const ext = path.extname(name).toLowerCase();
                    const item = {
                        path: abs,
                        name,
                        dir: path.dirname(abs),
                        ext,
                        size: lst.size,
                        mtime: lst.mtime,
                        isFile: true,
                    };
                    yield item;
                    yielded += 1;
                    count += 1;
                    if (count >= maxEntries) {
                        if (hooks) await hooks.run("afterScan", root, count);
                        return;
                    }
                    if (yielded >= yieldInterval) {
                        yielded = 0;
                        await _yield();
                    }
                }
            }
        }
    }
    if (hooks) await hooks.run("afterScan", root, count);
}

/**
 * Produce a stable, sorted listing and fingerprint over relative paths + mtimes + sizes.
 * @param {string} root
 * @param {string} [pattern]
 * @param {ScanOpts} [opts]
 */
async function snapshot(root, pattern, opts) {
    const files = [];
    for await (const e of scanDir(root, pattern, opts)) {
        files.push(e);
    }
    files.sort((a, b) => {
        const ra = path.relative(root, a.path).replace(/\\/g, "/");
        const rb = path.relative(root, b.path).replace(/\\/g, "/");
        return ra.localeCompare(rb);
    });
    const h = crypto.createHash("sha256");
    for (let i = 0; i < files.length; i += 1) {
        const rel = path.relative(root, files[i].path).replace(/\\/g, "/");
        h.update(rel);
        h.update("\0");
        h.update(String(files[i].size));
        h.update("\0");
        h.update(String(files[i].mtime.getTime()));
        h.update("\0");
    }
    const fingerprint = h.digest("hex");
    return { files, fingerprint };
}

// ---------- Watchers ----------
function watchFilesDebounced(files, opts) {
    return watchFiles(files, opts);
}
function watchDirDebounced(root, pattern, opts) {
    return watchDir(root, pattern, opts);
}

// ---------- Locks & concurrency ----------
/**
 * Acquire advisory lock-file.
 * @param {string} lockPath
 * @param {{staleMs?:number, pid?:boolean}} [opts]
 */
async function lock(lockPath, opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    const staleMs = Number.isInteger(options.staleMs) ? options.staleMs : 60_000;
    const writePid = options.pid !== false;
    const token = crypto.randomBytes(16).toString("hex");

    async function _writeLock() {
        let fh;
        try {
            fh = await fsp.open(lockPath, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 0o600);
            const payload = JSON.stringify({ pid: writePid ? process.pid : undefined, host: os.hostname(), ts: Date.now(), token });
            await fh.writeFile(payload, { encoding: "utf8" });
            await fh.sync();
        } finally {
            if (fh) {
                try {
                    await fh.close();
                } catch (_) {}
            }
        }
    }

    try {
        await _writeLock();
    } catch (e) {
        if (e && e.code === "EEXIST") {
            // check staleness
            try {
                const data = await fsp.readFile(lockPath, "utf8").catch(() => "");
                const meta = JSON.parse(data || "{}");
                const ts = Number(meta.ts) || 0;
                if (staleMs > 0 && Date.now() - ts > staleMs) {
                    try {
                        await fsp.unlink(lockPath);
                    } catch (_) {}
                    await _writeLock();
                } else {
                    throw err("ERR_LOCK_BUSY", "Lock is held", { lockPath, pid: meta.pid, host: meta.host });
                }
            } catch (e2) {
                throw err("ERR_LOCK_BUSY", "Lock is held", { lockPath, message: e2.message });
            }
        } else {
            throw err("ERR_LOCK_ACQUIRE", "Failed to acquire lock", { lockPath, message: e.message });
        }
    }

    async function unlock() {
        // verify token to ensure owner releases
        try {
            const data = await fsp.readFile(lockPath, "utf8");
            const meta = JSON.parse(data || "{}");
            const a = Buffer.from(String(meta.token || ""), "utf8");
            const b = Buffer.from(token, "utf8");
            const same = a.length === b.length && crypto.timingSafeEqual(a, b);
            if (same === true) {
                await fsp.unlink(lockPath).catch(() => {});
                return true;
            }
            return false;
        } catch {
            return false;
        }
    }

    return unlock;
}

const ioQueueRegistry = new WeakMap();
/**
 * @param {{concurrency?:number,maxQueue?:number,onDrop?:(info:any)=>void,keyFn?:(k:any)=>string}} opts
 */
// function createIOQueue(opts) {
//     return require("../queues").createIOQueue(opts);
// }

function createIOQueue(opts) {
    return _createIOQueue(opts);
}

// ---------- Integrity & temp ----------
/**
 * Streaming SHA-256 (or algo) over file.
 * @param {string} p
 * @param {{signal?:AbortSignal, maxBytes?:number, algo?:string}} [opts]
 */
async function sha256File(p, opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    const algo = typeof options.algo === "string" ? options.algo : "sha256";
    const maxBytes = Number.isFinite(options.maxBytes) ? options.maxBytes : Infinity;

    const h = crypto.createHash(algo);
    const rs = fs.createReadStream(p, { highWaterMark: 128 * 1024, signal: options.signal });
    let bytes = 0;

    return new Promise((resolve, reject) => {
        rs.on("data", (chunk) => {
            bytes += chunk.length;
            if (bytes > maxBytes) {
                rs.destroy(err("ERR_IO_MAX_BYTES", "File too large for hash", { path: p, maxBytes }));
                return;
            }
            h.update(chunk);
        });
        rs.on("error", (e) => reject(err("ERR_IO_STREAM", "Hash stream failed", { path: p, message: e.message })));
        rs.on("end", () => resolve(h.digest("hex")));
    });
}

/**
 * @param {string} prefix
 * @param {{dir?:string}} [opts]
 */
async function safeTempName(prefix, opts) {
    const dir = opts && typeof opts.dir === "string" ? opts.dir : os.tmpdir();
    for (let i = 0; i < 5; i += 1) {
        const name = `${prefix}-${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
        const full = path.join(dir, name);
        try {
            await fsp.stat(full);
        } catch {
            return full;
        }
        await _yield();
    }
    throw err("ERR_TEMP_COLLISION", "Unable to generate unique temp name", { prefix, dir });
}

/**
 * Best-effort cleanup for files older than threshold.
 * @param {string} dir
 * @param {{olderThanMs?:number}} [opts]
 */
async function cleanupTemp(dir, opts) {
    const olderThanMs = Number.isInteger(opts && opts.olderThanMs) ? opts.olderThanMs : 24 * 60 * 60 * 1000;
    let names;
    try {
        names = await fsp.readdir(dir);
    } catch {
        return 0;
    }
    let removed = 0;
    const now = Date.now();
    for (let i = 0; i < names.length; i += 1) {
        const p = path.join(dir, names[i]);
        let st;
        try {
            st = await fsp.stat(p);
        } catch {
            continue;
        }
        if (now - st.mtimeMs > olderThanMs) {
            try {
                await fsp.unlink(p);
                removed += 1;
            } catch {}
        }
        if ((i & 7) === 7) await _yield();
    }
    return removed;
}

// ---------- Public API ----------
export default {
    // paths & safety
    safeJoin,
    isWithinRoot,
    assertSafeName,
    resolveWithin,

    // read/write (streaming & atomic)
    readFileUTF8,
    readJSON,
    readNDJSON,
    writeFileAtomic,
    writeIfChanged,

    // scan & snapshot
    scanDir,
    snapshot,

    // watchers
    watchFiles: watchFilesDebounced,
    watchDir: watchDirDebounced,

    // locks & queues
    lock,
    createIOQueue,

    // integrity & temp
    sha256File,
    safeTempName,
    cleanupTemp,

    // hooks/plugins
    createHooks,
    use,
};


export  {
    // paths & safety
    safeJoin,
    isWithinRoot,
    assertSafeName,
    resolveWithin,

    // read/write (streaming & atomic)
    readFileUTF8,
    readJSON,
    readNDJSON,
    writeFileAtomic,
    writeIfChanged,

    // scan & snapshot
    scanDir,
    snapshot,

    // watchers
    // watchFiles: watchFilesDebounced,
    // watchDir: watchDirDebounced,
   watchFilesDebounced,
     watchDirDebounced,

    // locks & queues
    lock,
    createIOQueue,

    // integrity & temp
    sha256File,
    safeTempName,
    cleanupTemp,

    // hooks/plugins
    createHooks,
    use,
};



