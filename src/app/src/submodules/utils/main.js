'use strict';

// src/submodules/utils/main.js

import { randomUUID } from "node:crypto";

// --- 1. IP Address Extraction (Zero Allocation) ---

/**
 * Fast extraction of the client IP.
 * Avoids .split() which creates arrays for every proxy in the chain.
 */
export function pickIP(req, trustProxy) {
    const socket = req.socket;

    // 1. Direct Connection (Fastest)
    if (!trustProxy) {
        return (socket && socket.remoteAddress) || undefined;
    }

    // 2. Proxy Header Parsing (Low-Alloc)
    const headers = req.headers;
    const xff = headers["x-forwarded-for"];

    if (xff) {
        // Find first comma
        const idx = xff.indexOf(',');
        if (idx === -1) return xff.trim();
        return xff.substring(0, idx).trim();
    }

    // Fallbacks
    return headers["x-real-ip"] ||
           (socket && socket.remoteAddress) ||
           undefined;
}

// --- 2. URL Construction (Lazy & Cached) ---

/**
 * Efficiently constructs a WHATWG URL object from a Node request.
 * * Note: We manually construct the 'base' string (http://host)
 * only once per request context usually, but here we do it fast.
 */
export function toURL(req) {
    // 1. Determine Protocol
    // If encrypted, it's https. If behind trusted proxy, check header.
    // (Note: The Request class handles trustProxy logic for protocol,
    // so we assume req.socket.encrypted is the ground truth for the raw socket).
    const encrypted = req.socket ? req.socket.encrypted : false;
    const proto = encrypted ? "https" : "http";

    // 2. Determine Host
    // req.headers is a plain object in Node.
    const host = req.headers.host || "localhost";

    // 3. Construct (Native C++ path)
    return new URL(req.url, `${proto}://${host}`);
}

// --- 3. ID Generation (Native Speed) ---

/**
 * Generates a unique Request ID.
 * Prefers native C++ randomUUID if available (Node 14.17+).
 */
export const makeRequestId = randomUUID || function fastId() {
    // Fallback for ancient environments (or if you want purely numeric IDs)
    // Format: <timestamp_hex>-<random_hex>
    return Date.now().toString(16) + "-" + Math.random().toString(16).slice(2, 8);
};

// --- 4. Vary Header Append (String Scan) ---

/**
 * Appends a field to the Vary header without creating Set objects/Arrays
 * if simple appending works.
 */
export function varyAppend(header, field) {
    if (!header) return field;

    // Check if exists (Case insensitive check is hard without allocations,
    // so we do a "good enough" check or strict check).
    // For pure speed, we just check existence. Standard Vary lists are short.

    const str = String(header);
    const fieldStr = String(field);

    // Naive check: if the string is already there, don't append.
    // (This misses "User-Agent" vs "user-agent", but is O(N) string scan).
    if (str.indexOf(fieldStr) !== -1) {
        return str;
    }

    return str + ", " + fieldStr;
}

// --- 5. Server Timing (Template Literal) ---

export function setServerTiming(res, entries) {
    // Flatten entries efficiently
    let header = "";

    if (typeof entries === 'string') {
        header = entries;
    } else if (Array.isArray(entries)) {
        header = entries.join(", ");
    } else if (entries && entries.name) {
        header = entries.name;
        if (entries.dur) header += `;dur=${entries.dur}`;
        if (entries.desc) header += `;desc="${entries.desc}"`;
    }

    if (!header) return;

    const existing = res.getHeader("Server-Timing");
    if (existing) {
        res.setHeader("Server-Timing", existing + ", " + header);
    } else {
        res.setHeader("Server-Timing", header);
    }
}

// Export bundle
export default {
    pickIP,
    toURL,
    makeRequestId,
    varyAppend,
    setServerTiming
};
