"use strict";

const crypto = require("crypto");

function rand(n = 16) {
    return crypto.randomBytes(n).toString("hex");
}

function boundary(prefix = "bnd") {
    return `${prefix}__${rand(12)}`;
}

function messageId(domain = "localhost") {
    const ts = Date.now().toString(36);
    const id = `${rand(8)}.${ts}.${process.pid}`;
    return `<${id}@${domain}>`;
}

function idempotency() {
    // 128-bit random token
    return rand(16);
}

module.exports = { rand, boundary, messageId, idempotency };


