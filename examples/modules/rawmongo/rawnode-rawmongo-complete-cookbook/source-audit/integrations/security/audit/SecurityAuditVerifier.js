'use strict';

import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { hmacSha256, safeEqual, sha256, stableStringify } from '../support/safe.js';

/**
 * Streaming verifier for RawNode Security tamper-evident audit chains.
 * Verification is bounded by line size and entry count and never loads a full
 * audit file into memory.
 */
export class SecurityAuditVerifier {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.key = options.key || null;
    this.stream = options.stream || 'application';
    this.maxLineBytes = Math.max(1_024, Number(options.maxLineBytes) || 1024 * 1024);
    this.maxEntries = Math.max(1, Number(options.maxEntries) || 10_000_000);
    this.algorithm = this.key ? 'hmac-sha256' : 'sha256';
  }

  async verify(entries, options = {}) {
    let previousHash = options.previousHash || '0'.repeat(64);
    let sequence = Math.max(0, Number(options.sequence) || 0);
    let checked = 0;
    const failures = [];
    const limit = Math.min(this.maxEntries, Math.max(1, Number(options.limit) || this.maxEntries));

    for await (const raw of entries || []) {
      if (checked >= limit) break;
      if (options.signal?.aborted) throw abortReason(options.signal);
      const entry = normalizeEntry(raw);
      checked++;
      const expectedSequence = sequence + 1;
      if (!entry) {
        failures.push({ code: 'SECURITY_AUDIT_ENTRY_INVALID', index: checked - 1 });
        if (options.stopOnFirst) break;
        continue;
      }
      if (entry.event?.verificationFailure) {
        failures.push({ ...entry.event.verificationFailure, index: checked - 1 });
        if (options.stopOnFirst) break;
        continue;
      }
      if (entry.stream !== (options.stream || this.stream)) {
        failures.push({ code: 'SECURITY_AUDIT_STREAM_MISMATCH', index: checked - 1, expected: options.stream || this.stream, actual: entry.stream });
      }
      if (Number(entry.sequence) !== expectedSequence) {
        failures.push({ code: 'SECURITY_AUDIT_SEQUENCE_GAP', index: checked - 1, expected: expectedSequence, actual: entry.sequence });
      }
      if (entry.previousHash !== previousHash) {
        failures.push({ code: 'SECURITY_AUDIT_PREVIOUS_HASH_MISMATCH', index: checked - 1, sequence: entry.sequence, expected: previousHash, actual: entry.previousHash });
      }
      const body = {
        stream: entry.stream,
        sequence: Number(entry.sequence),
        previousHash: entry.previousHash,
        event: withoutChain(entry.event),
      };
      const expectedHash = this.key
        ? hmacSha256(this.key, stableStringify(body))
        : sha256(stableStringify(body));
      if (!entry.hash || !safeEqual(expectedHash, entry.hash)) {
        failures.push({ code: 'SECURITY_AUDIT_HASH_MISMATCH', index: checked - 1, sequence: entry.sequence, expected: expectedHash, actual: entry.hash || null });
      }
      sequence = Number.isSafeInteger(Number(entry.sequence)) ? Number(entry.sequence) : expectedSequence;
      previousHash = entry.hash || previousHash;
      if (failures.length && options.stopOnFirst) break;
      if ((checked & 1023) === 0) await new Promise((resolve) => setImmediate(resolve));
    }

    return Object.freeze({
      ok: failures.length === 0,
      algorithm: this.algorithm,
      stream: options.stream || this.stream,
      checked,
      sequence,
      previousHash,
      failures: Object.freeze(failures.map((failure) => Object.freeze(failure))),
    });
  }

  async verifyJsonl(file, options = {}) {
    const requested = path.resolve(this.root, String(file || 'storage/logs/security-audit.jsonl'));
    assertInside(this.root, requested);
    const canonical = await realpath(requested);
    assertInside(this.root, canonical);
    const information = await stat(canonical);
    if (!information.isFile()) throw new TypeError('Security audit JSONL source must be a regular file.');

    const stream = createReadStream(canonical, { encoding: 'utf8', highWaterMark: Math.min(this.maxLineBytes, 64 * 1024) });
    const lines = readline.createInterface({ input: stream, crlfDelay: Infinity });
    const self = this;
    async function* parsed() {
      let lineNumber = 0;
      for await (const line of lines) {
        lineNumber++;
        if (options.signal?.aborted) throw abortReason(options.signal);
        if (!line.trim()) continue;
        const bytes = Buffer.byteLength(line);
        if (bytes > self.maxLineBytes) {
          yield { __verificationFailure: { code: 'SECURITY_AUDIT_LINE_TOO_LARGE', line: lineNumber, bytes, maxBytes: self.maxLineBytes } };
          if (options.stopOnFirst) return;
          continue;
        }
        try { yield JSON.parse(line); }
        catch (error) {
          yield { __verificationFailure: { code: 'SECURITY_AUDIT_JSON_INVALID', line: lineNumber, message: error?.message || String(error) } };
          if (options.stopOnFirst) return;
        }
      }
    }

    try {
      const report = await this.verify(withParseFailures(parsed()), options);
      return Object.freeze({ ...report, file: path.relative(this.root, canonical).split(path.sep).join('/') });
    } finally {
      lines.close();
      stream.destroy();
    }
  }
}

async function* withParseFailures(entries) {
  for await (const entry of entries) {
    if (!entry?.__verificationFailure) { yield entry; continue; }
    yield {
      stream: 'invalid',
      sequence: Number.NaN,
      previousHash: null,
      hash: null,
      event: { verificationFailure: entry.__verificationFailure },
    };
  }
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.chain && raw.event) return {
    stream: raw.chain.stream,
    sequence: raw.chain.sequence,
    previousHash: raw.chain.previousHash,
    hash: raw.chain.hash,
    event: raw.event,
  };
  const event = raw.event || raw;
  return {
    stream: raw.stream ?? event.stream,
    sequence: raw.sequence ?? event.sequence,
    previousHash: raw.previousHash ?? event.previousHash,
    hash: raw.hash ?? event.hash,
    event,
  };
}
function withoutChain(event) { const output = { ...(event || {}) }; delete output.hash; delete output.previousHash; return output; }
function assertInside(root, candidate) { const relative = path.relative(root, candidate); if (relative.startsWith('..') || path.isAbsolute(relative)) throw new TypeError('Security audit verification source must remain inside the application root.'); }
function abortReason(signal) { return signal.reason instanceof Error ? signal.reason : Object.assign(new Error('Security audit verification was aborted.'), { code: 'SECURITY_OPERATION_ABORTED' }); }

export default SecurityAuditVerifier;
