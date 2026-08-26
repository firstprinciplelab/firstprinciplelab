"use strict";

const { domainToASCII } = require("url");

function sanitizeHeaderName(name) {
    return String(name || "")
        .replace(/[\r\n:]/g, "")
        .trim();
}

function sanitizeHeaderValue(value) {
    // Deny CR/LF to prevent header injection
    return String(value == null ? "" : value)
        .replace(/[\r\n]/g, " ")
        .trim();
}

function parseAddress(input) {
    // lightweight, RFC5322-ish (good enough baseline)
    const s = String(input || "").trim();
    if (s.length === 0) throw new Error("Empty address");
    let name = "";
    let addr = s;

    const m = s.match(/^(?:"?([^"]*)"?\s)?<?([^<>@\s]+@[^<>@\s]+)>?$/);
    if (m) {
        name = (m[1] || "").trim();
        addr = (m[2] || "").trim();
    }
    const parts = addr.split("@");
    if (parts.length !== 2) throw new Error("Invalid email");
    const local = parts[0];
    const asciiDomain = domainToASCII(parts[1]);
    if (!asciiDomain) throw new Error("Invalid domain");
    const address = `${local}@${asciiDomain}`;
    return { name, address };
}

function ensureArray(x) {
    if (Array.isArray(x)) return x;
    if (x == null) return [];
    return [x];
}

module.exports = {
    sanitizeHeaderName,
    sanitizeHeaderValue,
    parseAddress,
    ensureArray,
};


