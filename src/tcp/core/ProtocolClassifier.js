'use strict';

import { FRAME_TYPE, HEADER_SIZE as V2_HEADER_SIZE, isKnownFrameType } from '../utils/Framer.js';
import { V3_MAGIC, V3_VERSION } from '../protocol/v3/FrameHeader.js';

const HTTP1_PREFIXES = Object.freeze([
  'GET ', 'POST ', 'PUT ', 'DELETE ', 'PATCH ', 'HEAD ', 'OPTIONS ',
  'CONNECT ', 'TRACE ',
].map((value) => Buffer.from(value, 'ascii')));
const HTTP2_PREFACE = Buffer.from('PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n', 'ascii');
const TLS_PREFIX = Buffer.from([0x16, 0x03]);
const DEFAULT_RAW_PREFACES = Object.freeze([
  Buffer.from('RNTP/1\n', 'ascii'),
  Buffer.from('RAWNODE/1\n', 'ascii'),
]);

function prefixMatch(buffer, prefix) {
  const length = Math.min(buffer.length, prefix.length);
  if (!buffer.subarray(0, length).equals(prefix.subarray(0, length))) return 'none';
  return buffer.length < prefix.length ? 'partial' : 'match';
}

function normalizedPrefaces(value) {
  const list = value == null ? DEFAULT_RAW_PREFACES : (Array.isArray(value) ? value : [value]);
  return list.map((entry) => Buffer.isBuffer(entry) ? entry : Buffer.from(String(entry), 'ascii')).filter((entry) => entry.length > 0);
}

export class ProtocolClassifier {
  constructor(options = {}) {
    this.maxBytes = Math.max(8, Number(options.maxBytes ?? options.maxSniffBytes) || 64);
    this.maxFrameSize = Math.max(0, Number(options.maxFrameSize) || 8 * 1024 * 1024);
    this.allowV2Frames = options.allowV2Frames !== false;
    this.allowV3Frames = options.allowV3Frames !== false;
    this.rawPrefaces = normalizedPrefaces(options.rawPrefaces);
    this.detectors = Array.isArray(options.detectors)
      ? options.detectors.filter((detector) => typeof detector === 'function').slice(0, 16)
      : [];
  }

  classify(input) {
    const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
    if (buffer.length === 0) return { status: 'undecided', reason: 'empty' };

    const tlsState = prefixMatch(buffer, TLS_PREFIX);
    if (tlsState === 'partial') return { status: 'undecided', reason: 'tls-prefix' };
    if (tlsState === 'match') {
      if (buffer.length < 3) return { status: 'undecided', reason: 'tls-version' };
      if (buffer[2] >= 0x01 && buffer[2] <= 0x04) return { status: 'identified', protocol: 'tls', reason: 'tls-client-hello' };
    }

    if (this.allowV3Frames) {
      if (buffer[0] === (V3_MAGIC >>> 8)) {
        if (buffer.length < 2) return { status: 'undecided', reason: 'rawnode-v3-magic' };
        if (buffer.readUInt16BE(0) === V3_MAGIC) {
          if (buffer.length < 3) return { status: 'undecided', reason: 'rawnode-v3-version' };
          if (buffer[2] === V3_VERSION) return { status: 'identified', protocol: 'tcp', reason: 'rawnode-v3' };
          return { status: 'invalid', reason: 'RAWNODE_V3_VERSION_UNSUPPORTED' };
        }
      }
    }

    for (const preface of this.rawPrefaces) {
      const state = prefixMatch(buffer, preface);
      if (state === 'partial') return { status: 'undecided', reason: 'rawnode-preface' };
      if (state === 'match') return { status: 'identified', protocol: 'tcp', reason: 'rawnode-preface' };
    }

    if (this.allowV2Frames && buffer.length >= V2_HEADER_SIZE) {
      const length = buffer.readUInt32BE(0);
      const type = buffer.readUInt8(4);
      if (isKnownFrameType(type) && length <= this.maxFrameSize) {
        return { status: 'identified', protocol: 'tcp', reason: 'rawnode-v2-frame', frame: { length, type } };
      }
      if (isKnownFrameType(type) && length > this.maxFrameSize) {
        return { status: 'invalid', reason: 'RAWNODE_FRAME_LENGTH_INVALID', frame: { length, type, maxFrameSize: this.maxFrameSize } };
      }
    }

    const h2 = prefixMatch(buffer, HTTP2_PREFACE);
    if (h2 === 'partial') return { status: 'undecided', reason: 'http2-preface' };
    if (h2 === 'match') return { status: 'identified', protocol: 'http2', reason: 'http2-preface' };

    let httpPartial = false;
    for (const prefix of HTTP1_PREFIXES) {
      const state = prefixMatch(buffer, prefix);
      if (state === 'match') return { status: 'identified', protocol: 'http', reason: 'http1-method' };
      if (state === 'partial') httpPartial = true;
    }
    if (httpPartial) return { status: 'undecided', reason: 'http1-method-prefix' };

    for (const detector of this.detectors) {
      let result = null;
      try { result = detector(buffer, { maxBytes: this.maxBytes, maxFrameSize: this.maxFrameSize }); }
      catch { return { status: 'invalid', reason: 'CUSTOM_PROTOCOL_DETECTOR_FAILED' }; }
      if (!result) continue;
      if (typeof result === 'string') return { status: 'identified', protocol: result, reason: 'custom-detector' };
      if (result.status) return result;
      if (result.protocol) return { status: 'identified', reason: result.reason || 'custom-detector', ...result };
    }

    if (buffer.length >= this.maxBytes) return { status: 'ambiguous', reason: 'sniff-budget-exhausted' };
    return { status: 'undecided', reason: 'insufficient-positive-signal' };
  }
}

export { FRAME_TYPE };
export default ProtocolClassifier;
