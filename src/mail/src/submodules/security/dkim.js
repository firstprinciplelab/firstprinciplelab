"use strict";

const crypto = require("crypto");

// Minimal DKIM relaxed/relaxed canonicalization and RSA-SHA256 signing.
// For large messages, this version buffers the full MIME for signing.
// A streaming variant is planned.

function canonicalizeBodyRelaxed(body) {
    // 1) Reduce WSP at end of lines; 2) Ignore trailing empty lines; 3) Ensure CRLF termination
    const lines = body
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((l) => l.replace(/[ \t]+$/g, ""));
    // remove trailing empty lines
    while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
    const out = lines.join("\r\n") + "\r\n";
    return out;
}

function canonicalizeHeaderRelaxed(name, value) {
    const n = name.toLowerCase().replace(/\s+/g, "");
    const v = String(value)
        .replace(/\r\n\s+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    return `${n}:${v}`;
}

function sign({ domain, selector, privateKeyPem, headers, algorithm = "rsa-sha256" }, rawMime) {
    if (!domain || !selector || !privateKeyPem) throw new Error("DKIM config incomplete");

    const raw = Buffer.isBuffer(rawMime) ? rawMime.toString("utf8") : String(rawMime || "");
    const [rawHeaders, rawBody = ""] = raw.split(/\r\n\r\n/);
    const bodyCanon = canonicalizeBodyRelaxed(rawBody);
    const bh = crypto.createHash("sha256").update(bodyCanon, "utf8").digest("base64");

    const headerMap = {};
    for (const line of rawHeaders.split(/\r\n/)) {
        const i = line.indexOf(":");
        if (i === -1) continue;
        const name = line.slice(0, i);
        const value = line.slice(i + 1);
        const lc = name.toLowerCase();
        if (!headerMap[lc]) headerMap[lc] = [];
        headerMap[lc].push(value);
    }

    const signHeaders = (headers && headers.length ? headers : ["from", "to", "subject", "date", "mime-version", "content-type", "message-id", "reply-to"]).map((h) => h.toLowerCase());

    const hTag = signHeaders.join(":");

    // Build DKIM-Signature header without b=
    const dkimFields = [`v=1`, `a=${algorithm}`, `d=${domain}`, `s=${selector}`, `c=relaxed/relaxed`, `q=dns/txt`, `t=${Math.floor(Date.now() / 1000)}`, `h=${hTag}`, `bh=${bh}`, `b=`];
    const dkimHeaderName = "DKIM-Signature";
    const dkimHeaderValueNoB = dkimFields.join("; ");

    // Build canonicalized header block to sign (including dkim header without signature)
    const linesToSign = [];
    for (const hn of signHeaders) {
        const arr = headerMap[hn];
        if (!arr || arr.length === 0) continue;
        // per RFC, sign the last occurrence of each
        const value = arr[arr.length - 1];
        linesToSign.push(canonicalizeHeaderRelaxed(hn, value));
    }
    linesToSign.push(canonicalizeHeaderRelaxed("dkim-signature", dkimHeaderValueNoB));

    const signingInput = linesToSign.join("\r\n");
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(signingInput, "utf8");
    const sig = signer.sign(privateKeyPem).toString("base64");

    const dkimHeaderFull = `${dkimHeaderName}: ${dkimHeaderValueNoB}${sig}`;
    return { headerLine: dkimHeaderFull, bh };
}

module.exports = {
    sign,
    canonicalizeBodyRelaxed,
    canonicalizeHeaderRelaxed,
};


