'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const crypto = require('node:crypto');
const { PassThrough } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const os = require('node:os');
const path = require('node:path');
const { canonicalizeHeaderRelaxed } = require('./dkim');

async function findHeaderEnd(file, maxBytes = 1024 * 256) {
  const stat = await fsp.stat(file);
  const len = Math.min(maxBytes, stat.size);
  const buf = Buffer.allocUnsafe(len);
  const fh = await fsp.open(file, 'r');
  try {
    const { bytesRead } = await fh.read(buf, 0, len, 0);
    const view = buf.subarray(0, bytesRead);
    const idx = view.indexOf('\r\n\r\n');
    if (idx === -1) throw new Error('Cannot locate header/body separator for DKIM');
    return { headerEnd: idx + 4, headerBuf: view.subarray(0, idx + 2) };
  } finally {
    await fh.close();
  }
}

function relaxedBodyHashFromFile(file, start) {
  const hash = crypto.createHash('sha256');
  const reader = fs.createReadStream(file, { start, emitClose: true });
  let carry = '';
  return new Promise((resolve, reject) => {
    const lines = [];
    reader.on('data', (chunk) => {
      carry += chunk.toString('utf8');
      const parts = carry.split(/\r\n/g);
      carry = parts.pop();
      for (const p of parts) lines.push(p.replace(/[ \t]+$/g, ''));
    });
    reader.on('end', () => {
      if (carry.length) lines.push(carry.replace(/[ \t]+$/g, ''));
      while (lines.length && lines[lines.length - 1] === '') lines.pop();
      const canon = lines.join('\r\n') + '\r\n';
      hash.update(canon, 'utf8');
      resolve(hash.digest('base64'));
    });
    reader.on('error', reject);
  });
}

function signHeaders({ domain, selector, privateKeyPem, signHeaders = [] }, headerText, bh) {
  const selected = (signHeaders.length ? signHeaders : ['from', 'to', 'subject', 'date', 'message-id', 'mime-version', 'content-type', 'reply-to']).map((h) => h.toLowerCase());
  const map = {};
  for (const line of headerText.split(/\r\n/)) {
    if (!line) continue;
    const i = line.indexOf(':');
    if (i === -1) continue;
    const name = line.slice(0, i);
    const val = line.slice(i + 1);
    map[name.toLowerCase()] = val;
  }
  const dkimFields = [`v=1`, `a=rsa-sha256`, `d=${domain}`, `s=${selector}`, `c=relaxed/relaxed`, `q=dns/txt`, `t=${Math.floor(Date.now() / 1000)}`, `h=${selected.join(':')}`, `bh=${bh}`, `b=`].join('; ');
  const linesToSign = [];
  for (const h of selected) if (map[h] != null) linesToSign.push(canonicalizeHeaderRelaxed(h, map[h]));
  linesToSign.push(canonicalizeHeaderRelaxed('dkim-signature', dkimFields));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(linesToSign.join('\r\n'), 'utf8');
  const b = signer.sign(privateKeyPem).toString('base64');
  return `DKIM-Signature: ${dkimFields}${b}`;
}

async function spoolAndSign(mimeStream, dkim, tmpDir) {
  const dir = tmpDir || path.join(os.tmpdir(), 'rawnode-mail-spool');
  await fsp.mkdir(dir, { recursive: true });
  const file = path.join(dir, `mime-${Date.now()}-${Math.random().toString(36).slice(2)}.eml`);

  await pipeline(mimeStream, fs.createWriteStream(file));

  const { headerEnd, headerBuf } = await findHeaderEnd(file);
  const bh = await relaxedBodyHashFromFile(file, headerEnd);
  const dkimHeader = signHeaders({
    domain: dkim.domain,
    selector: dkim.selector,
    privateKeyPem: dkim.privateKeyPem,
    signHeaders: dkim.headers || [],
  }, headerBuf.toString('utf8'), bh);

  const head = Buffer.concat([headerBuf, Buffer.from('\r\n' + dkimHeader + '\r\n')]);
  const out = new PassThrough();

  out.write(head);
  const bodyStream = fs.createReadStream(file, { start: headerEnd });
  bodyStream.pipe(out, { end: true });

  const cleanup = async () => {
    try { await fsp.unlink(file); } catch (_) {}
  };
  bodyStream.on('close', () => { cleanup(); });
  return { stream: out, cleanup };
}

module.exports = { spoolAndSign };
