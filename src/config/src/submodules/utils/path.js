"use strict";
import path from "path";
import { err } from "./errors.js";

// moved import for path// moved import for { err }

function _hasNul(s) {
    return typeof s === "string" && s.indexOf("\0") !== -1;
}

function isWithinRoot(root, p) {
    if (typeof root !== "string" || typeof p !== "string") {
        throw err("ERR_PATH_TYPE", "root and path must be strings", { rootType: typeof root, pathType: typeof p });
    }
    if (_hasNul(root) === true || _hasNul(p) === true) {
        throw err("ERR_PATH_NUL", "NUL byte in path", { root: "<redacted>", path: "<redacted>" });
    }
    const rootAbs = path.resolve(root);
    const targetAbs = path.resolve(rootAbs, p);
    if (rootAbs === targetAbs) return true;
    // Fast fail on different drive letters (Windows)
    if (process.platform === "win32" && rootAbs.toLowerCase().slice(0, 2) !== targetAbs.toLowerCase().slice(0, 2)) {
        return false;
    }
    const rel = path.relative(rootAbs, targetAbs);
    if (rel === "") return true;
    if (rel === "." || rel === "") return true;
    if (rel === ".." || rel.startsWith(".." + path.sep)) return false;
    // Ensure prefix match on a segment boundary
    return targetAbs.startsWith(rootAbs.endsWith(path.sep) ? rootAbs : rootAbs + path.sep);
}

function safeJoin(root, rel) {
    const full = path.resolve(root, rel);
    if (isWithinRoot(root, full) === false) {
        throw err("ERR_PATH_TRAVERSAL", "Path escapes root", { root, rel });
    }
    return full;
}

// Returns a normalized lowercase extension if allowed, else '' (empty string)
function normalizeExt(name, allowed) {
    if (typeof name !== "string") throw err("ERR_EXT_TYPE", "name must be a string");
    const ext = path.extname(name).toLowerCase();
    const allow = typeof allowed === "string" ? allowed.toLowerCase().split("|").filter(Boolean) : [];
    if (ext !== "" && allow.indexOf(ext) !== -1) return ext;
    return "";
}

function assertSafeName(name) {
    if (typeof name !== "string") throw err("ERR_NAME_TYPE", "Name must be a string");
    if (name.indexOf("\0") !== -1) throw err("ERR_NAME_NUL", "Name contains NUL byte");
    if (/[\u0000-\u001F\u007F]/.test(name) === true) throw err("ERR_NAME_CTRL", "Name contains control characters");
    if (name.includes("/") === true || name.includes("\\") === true) throw err("ERR_NAME_SEP", "Name must not contain path separators");
    // Windows reserved device names (case-insensitive), even with extensions
    const base = name.split(".")[0].toUpperCase();
    const reserved = new Set(["CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"]);
    if (reserved.has(base) === true) throw err("ERR_NAME_RESERVED", "Reserved DOS device name", { name });
    return true;
}

/**
 * Resolve a path within a sandbox root. Symlinks are NOT allowed to escape `root`.
 * If target does not exist, ancestors are verified; returns absolute path.
 * @param {string} root
 * @param {string} rel
 * @param {{allowSymlink?:boolean}} [opts]
 */
async function resolveWithin(root, rel, opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    const allowSymlink = options.allowSymlink === true;

    if (typeof root !== "string" || typeof rel !== "string") {
        throw err("ERR_PATH_TYPE", "root and rel must be strings", { rootType: typeof root, relType: typeof rel });
    }
    if (_hasNul(root) === true || _hasNul(rel) === true) {
        throw err("ERR_PATH_NUL", "NUL byte in path", { root: "<redacted>" });
    }

    const rootReal = await fsp.realpath(root).catch((e) => {
        throw err("ERR_ROOT_REALPATH", "Failed to realpath root", { root, message: e.message });
    });
    const abs = path.resolve(rootReal, rel);

    // Validate each existing segment for symlinks escaping the root when not allowed
    if (allowSymlink === false) {
        const relToRoot = path.relative(rootReal, abs);
        const segments = relToRoot.split(path.sep).filter(Boolean);
        let cur = rootReal;
        for (let i = 0; i < segments.length; i += 1) {
            const seg = segments[i];
            try {
                assertSafeName(seg);
            } catch (e) {
                throw err("ERR_SEGMENT_UNSAFE", "Unsafe path segment", { seg });
            }
            const next = path.join(cur, seg);
            try {
                const lst = await fsp.lstat(next);
                if (lst.isSymbolicLink() === true) {
                    const real = await fsp.realpath(next);
                    // Must remain inside root
                    if (real === rootReal) {
                        cur = real;
                        continue;
                    }
                    const ok = real === rootReal || real.startsWith(rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep);
                    if (ok === false) {
                        throw err("ERR_PATH_SYMLINK", "Symlink escapes root", { link: next, resolved: real, root: rootReal });
                    }
                    cur = real;
                } else {
                    cur = next;
                }
            } catch (e) {
                // Segment missing; stop verifying deeper
                break;
            }
        }
    }

    // If target exists, verify final realpath; else ensure prefix within root
    try {
        const finalReal = await fsp.realpath(abs);
        const ok = finalReal === rootReal || finalReal.startsWith(rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep);
        if (ok === false) throw err("ERR_PATH_TRAVERSAL", "Path escapes root", { path: finalReal, root: rootReal });
        return finalReal;
    } catch {
        const ok = abs === rootReal || abs.startsWith(rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep);
        if (ok === false) throw err("ERR_PATH_TRAVERSAL", "Path escapes root", { path: abs, root: rootReal });
        return abs;
    }
}

export default { safeJoin, isWithinRoot, normalizeExt, resolveWithin, assertSafeName };

export  { safeJoin, isWithinRoot, normalizeExt, resolveWithin, assertSafeName };


