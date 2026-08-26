'use strict';

// src/udp/protocol/codec/index.js
//
// Pluggable message codecs:
// - JSON codec (legacy default): {p, d, i?} JSON UTF-8
// - RN frame codec: binary envelope + optional AEAD (AES-256-GCM / ChaCha20-Poly1305)
//
// Frame format (outer):
//   [0..1]  magic "RN"
//   [2]     version (1)
//   [3]     flags: low-nibble = baseFlags, high-nibble = keyId (0..15)
//   [4..7]  seq (u32 BE)
//   [8..]   payload (plaintext OR ciphertext)
//   [... ]  tag (16 bytes) if encrypted
//
// Inner payload (plaintext after decrypt):
//   u16 pathLen, pathBytes(utf8)
//   if baseFlags & HAS_ID: u32 id
//   u8 bodyType (0=json, 1=raw, 2=undefined)
//   u32 bodyLen
//   bodyBytes

//   if baseFlags & COMPRESSED: zlib-deflateRaw-compressed bodyBytes


import { createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import {
  deflateRawSync,
  inflateRawSync,
  brotliCompressSync,
  brotliDecompressSync,
  constants as ZLIB
} from 'node:zlib';


import { ReplayWindow64 } from './replay-window.js';
import {
  normalizeSecrets,
  hkdfExtractSha256,
  hkdfExpandSha256,
  randomU32,
  deriveSessionSalt
} from './crypto.js';


export { deriveSessionSalt } from './crypto.js';

const MAGIC0 = 0x52; // 'R'
const MAGIC1 = 0x4E; // 'N'
const VERSION = 1;

const HEADER_LEN = 8;
const TAG_LEN = 16;

// const BASE_FLAG_ENCRYPTED  = 1 << 0;
// const BASE_FLAG_HAS_ID     = 1 << 1;
// const BASE_FLAG_COMPRESSED = 1 << 2; // deflateRaw-compressed JSON bodyBytes

const BASE_FLAG_ENCRYPTED  = 1 << 0;
const BASE_FLAG_HAS_ID     = 1 << 1;
const BASE_FLAG_COMPRESSED = 1 << 2; // compressed JSON bodyBytes
const BASE_FLAG_COMP_BROTLI = 1 << 3; // if COMPRESSED: 1=brotli, 0=deflateRaw

// Codec capability bits (handshake negotiation payload is a single u8 bitmask)
export const CODEC_CAP_BROTLI   = 1 << 0; // supports brotli compression flag
export const CODEC_CAP_FRAME_V1 = 1 << 1; // supports RN frame codec v1
export const CODEC_CAP_AEAD     = 1 << 2; // supports AEAD framing (AES-GCM/ChaCha20)



const BODY_JSON      = 0;
const BODY_RAW       = 1;
const BODY_UNDEFINED = 2;

function codecError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function isFrame(buf) {
  return (
    buf &&
    buf.length >= HEADER_LEN &&
    buf[0] === MAGIC0 &&
    buf[1] === MAGIC1 &&
    buf[2] === VERSION
  );
}

function normalizeBindHandshake(v) {
  if (v === false) return false;
  if (v === 'require') return 'require';
  // default: prefer if available, otherwise fall back to empty salt
  return 'prefer';
}

function deriveKeyIdFromSecret(secret) {
  // Stable 4-bit key id derived from the key material (for rotation ergonomics).
  // Collisions are possible (4 bits), so decrypt path may try multiple candidates.
  const h = createHash('sha256');
  h.update('rn|udp|keyid|v1|');
  h.update(secret);
  return (h.digest()[0] & 0x0f) >>> 0;
}

function normalizeKeyRing(enc = {}) {
  // Supported formats:
  //  - secrets: [Buffer|string, ...]
  //  - secret: Buffer|string (legacy)
  //  - secrets: [{ key, id? }...] (optional advanced)
  let raw = enc.secrets ?? (enc.secret ? [enc.secret] : null);
  if (raw == null) raw = [];
  if (!Array.isArray(raw)) raw = [raw];

  /** @type {Buffer[]} */
  const secrets = [];
  /** @type {number[]} */
  const keyIds = [];

  for (const entry of raw) {
    if (!entry) continue;

    // Advanced entry: { key, id? }
    if (typeof entry === 'object' && !Buffer.isBuffer(entry) && !(entry instanceof Uint8Array)) {
      const key = entry.key ?? entry.secret ?? entry.value;
      const buf = normalizeSecrets(key)[0];
      if (!buf) continue;

      const explicit = entry.id ?? entry.keyId;
      const kid = (explicit === undefined || explicit === null)
        ? deriveKeyIdFromSecret(buf)
        : ((explicit | 0) & 0x0f);

      secrets.push(buf);
      keyIds.push(kid >>> 0);
      continue;
    }

    // Simple secret
    const buf = normalizeSecrets(entry)[0];
    if (!buf) continue;

    secrets.push(buf);
    keyIds.push(deriveKeyIdFromSecret(buf));
  }

  // keyId -> secretIndex[] mapping (0..15)
  const keyIdMap = Array.from({ length: 16 }, () => []);
  for (let i = 0; i < keyIds.length; i++) {
    keyIdMap[keyIds[i] & 0x0f].push(i);
  }

  return { secrets, keyIds, keyIdMap };
}

function normalizeEncryptionOptions(enc = {}) {
  const enabled = !!enc.enabled;
  const required = !!enc.required;

  const { secrets, keyIds, keyIdMap } = normalizeKeyRing(enc);

  // Legacy semantics:
  // - if activeKeyId is provided => keyId == secretIndex (old behavior)
  // Rotation ergonomics:
  // - if activeKeyId is omitted => active secret is secrets[0] and keyId is derived from that key
  const activeKeyId = (enc.activeKeyId === undefined || enc.activeKeyId === null)
    ? null
    : ((enc.activeKeyId | 0) & 0x0f);

  const replayWindow = Number.isInteger(enc.replayWindow) ? enc.replayWindow : 64;

  let maxKeyAttempts = Number.isInteger(enc.maxKeyAttempts) ? enc.maxKeyAttempts : 4;
  if (maxKeyAttempts < 1) maxKeyAttempts = 1;
  if (maxKeyAttempts > 16) maxKeyAttempts = 16;

  return {
    enabled,
    required,
    algorithm: enc.algorithm ?? 'aes-256-gcm',

    secrets,
    keyIds,
    keyIdMap,

    activeKeyId,

    // Compatibility: also try `secrets[keyId]` on decrypt (old index-style keyIds)
    acceptLegacyKeyIdIndex: enc.acceptLegacyKeyIdIndex !== false,

    maxKeyAttempts,

    bindHandshake: normalizeBindHandshake(enc.bindHandshake),
    requireValidated: !!enc.requireValidated,
    replayWindow
  };
}


function normalizeCompressionOptions(comp = {}) {
  const enabled = !!comp.enabled;

  // Algorithm: 'deflateRaw' (fast) | 'brotli' (ratio) | 'auto' (heuristic)
  let algorithm = (typeof comp.algorithm === 'string') ? comp.algorithm : 'deflateRaw';
  if (algorithm === 'deflate') algorithm = 'deflateRaw';
  if (algorithm !== 'deflateRaw' && algorithm !== 'brotli' && algorithm !== 'auto') {
    algorithm = 'deflateRaw';
  }

  // Whether we advertise/accept brotli frames (and optionally use it for encode)
  const allowBrotli = (comp.allowBrotli !== false);

  let level = Number.isInteger(comp.level) ? comp.level : 1;
  if (level < 0) level = 0;
  if (level > 9) level = 9;

  let minBytes = Number.isInteger(comp.minBytes) ? comp.minBytes : 1024;
  if (minBytes < 0) minBytes = 0;

  let maxSyncBytes = Number.isInteger(comp.maxSyncBytes) ? comp.maxSyncBytes : (32 * 1024);
  if (maxSyncBytes < 0) maxSyncBytes = 0;

  // Brotli knobs (only used when algorithm='brotli'|'auto' and peer negotiated brotli)
  let brotliQuality = Number.isInteger(comp.brotliQuality) ? comp.brotliQuality : 4;
  if (brotliQuality < 0) brotliQuality = 0;
  if (brotliQuality > 11) brotliQuality = 11;

  let brotliLgwin = Number.isInteger(comp.brotliLgwin) ? comp.brotliLgwin : 22;
  if (brotliLgwin < 10) brotliLgwin = 10;
  if (brotliLgwin > 24) brotliLgwin = 24;

  const modeStr = (typeof comp.brotliMode === 'string') ? comp.brotliMode : 'text';
  const brotliMode =
    modeStr === 'generic' ? ZLIB.BROTLI_MODE_GENERIC :
    modeStr === 'font'    ? ZLIB.BROTLI_MODE_FONT :
                            ZLIB.BROTLI_MODE_TEXT;

  let brotliMinBytes = Number.isInteger(comp.brotliMinBytes) ? comp.brotliMinBytes : (4 * 1024);
  if (brotliMinBytes < 0) brotliMinBytes = 0;

  // Keep brotli synchronous work bounded (defaults lower than deflate)
  let brotliMaxSyncBytes = Number.isInteger(comp.brotliMaxSyncBytes)
    ? comp.brotliMaxSyncBytes
    : Math.min(maxSyncBytes, 16 * 1024);
  if (brotliMaxSyncBytes < 0) brotliMaxSyncBytes = 0;

  // Minimum number of bytes saved (not a ratio)
  let minSavings = Number.isInteger(comp.minSavings) ? comp.minSavings : 32;
  if (minSavings < 0) minSavings = 0;

  let maxInflateBytes = Number.isInteger(comp.maxInflateBytes) ? comp.maxInflateBytes : (64 * 1024);
  if (maxInflateBytes < 0) maxInflateBytes = 0;

  // If undefined, FrameCodec will default it to (enc.enabled||enc.required).
  const requireEncryption = (comp.requireEncryption === undefined) ? undefined : !!comp.requireEncryption;

  return {
    enabled,
    algorithm,
    allowBrotli,

    level,
    minBytes,
    maxSyncBytes,
    minSavings,
    maxInflateBytes,
    requireEncryption,

    brotliQuality,
    brotliMode,
    brotliLgwin,
    brotliMinBytes,
    brotliMaxSyncBytes
  };
}



function pickSalt(peer, bindHandshake) {
  if (bindHandshake === false) return Buffer.alloc(0);

  const s = peer?._sessionSalt;
  if (s && s.length) return s;

  if (bindHandshake === 'require') return null;
  return Buffer.alloc(0);
}

function deriveKeysForRole(secret, salt, algorithm, role /* 'client' | 'server' */) {
  // Key lengths: AES-128 = 16, AES-256 = 32, ChaCha20 = 32
  let keyLen = 32;
  if (algorithm.startsWith('aes-128-')) keyLen = 16;

  const prk = hkdfExtractSha256(salt, secret);

  const c2sKey = hkdfExpandSha256(prk, 'rn|udp|aead|v1|c2s|key', keyLen);
  const s2cKey = hkdfExpandSha256(prk, 'rn|udp|aead|v1|s2c|key', keyLen);

  const c2sNonce = hkdfExpandSha256(prk, 'rn|udp|aead|v1|c2s|nonce', 8);
  const s2cNonce = hkdfExpandSha256(prk, 'rn|udp|aead|v1|s2c|nonce', 8);

  if (role === 'client') {
    return {
      sendKey: c2sKey,
      recvKey: s2cKey,
      sendNoncePrefix: c2sNonce,
      recvNoncePrefix: s2cNonce
    };
  }

  // server
  return {
    sendKey: s2cKey,
    recvKey: c2sKey,
    sendNoncePrefix: s2cNonce,
    recvNoncePrefix: c2sNonce
  };
}

function getPeerCodecState(peer) {
  if (!peer) return null;
  if (!peer.__rnCodec) {
    peer.__rnCodec = {
  sendSeq: randomU32(),
  rxReplay: new ReplayWindow64(),
  // derived keys per secretIndex: { sendKey, recvKey, sendNoncePrefix, recvNoncePrefix }
  keysBySecret: [],
  // chosen salt buffer for this peer (stabilizes "prefer" behavior)
  salt: null
};

    // peer.__rnCodec = {
    //   sendSeq: randomU32(),
    //   rxReplay: new ReplayWindow64(),
    //   // derived keys per keyId (index): { sendKey, recvKey, sendNoncePrefix, recvNoncePrefix }
    //   keys: [],
    //   // chosen salt buffer for this peer (stabilizes "prefer" behavior)
    //   salt: null
    // };
  }
  return peer.__rnCodec;
}

class JsonCodec {
  constructor(limits = {}) {
    this.maxJsonBytes = limits.maxJsonBytes ?? (64 * 1024);

    // Capability bitmask (handshake advertisement)
    this.caps = 0;
  }


  encode(obj) {
    const s = JSON.stringify(obj);
    if (typeof s !== 'string') throw codecError('RN_CODEC_ENCODE', 'JSON stringify failed');
    return Buffer.from(s);
  }

  decode(buf) {
    if (!buf || buf.length === 0) throw codecError('RN_CODEC_FRAME', 'empty payload');
    if (buf.length > this.maxJsonBytes) throw codecError('RN_CODEC_LIMIT', 'json payload too large');

    try {
      return JSON.parse(buf.toString());
    } catch {
      throw codecError('RN_CODEC_JSON', 'json parse failed');
    }
  }
}

class FrameCodec {
  constructor(options = {}, role = 'server') {
    this.role = role === 'client' ? 'client' : 'server';

    this.allowLegacyJson = options.allowLegacyJson !== false;

    this.limits = options.limits ?? {};
    this.maxJsonBytes = this.limits.maxJsonBytes ?? (64 * 1024);

   this.enc = normalizeEncryptionOptions(options.encryption ?? {});
this.comp = normalizeCompressionOptions(options.compression ?? {});
this.json = new JsonCodec({ maxJsonBytes: this.maxJsonBytes });

// Default compression.requireEncryption to true when encryption is on.
// This prevents unauthenticated compressed input from triggering inflate work by default.
if (this.comp.requireEncryption === undefined) {
  this.comp.requireEncryption = !!(this.enc.enabled || this.enc.required);
}


// Capability bitmask (handshake advertisement)
this.caps = CODEC_CAP_FRAME_V1;
if (this.comp.allowBrotli) this.caps |= CODEC_CAP_BROTLI;
if (this.enc.enabled || this.enc.required) this.caps |= CODEC_CAP_AEAD;


// Config validation
if ((this.enc.enabled || this.enc.required) && this.enc.secrets.length === 0) {
  throw codecError('RN_CODEC_CONFIG', 'encryption enabled/required but no secrets provided');
}

if (this.comp.enabled && this.comp.requireEncryption && !(this.enc.enabled || this.enc.required)) {
  throw codecError('RN_CODEC_CONFIG', 'compression.requireEncryption=true requires encryption enabled/required');
}

// Precompute send key selection (fast path):
// - If activeKeyId is provided => legacy index semantics (keyId == secretIndex)
// - Otherwise => secrets[0] is active and keyId is derived (rotation-friendly)
this._sendSecretIndex = (this.enc.activeKeyId === null || this.enc.activeKeyId === undefined)
  ? 0
  : (this.enc.activeKeyId & 0x0f);

this._sendKeyId = (this.enc.activeKeyId === null || this.enc.activeKeyId === undefined)
  ? ((this.enc.keyIds?.[this._sendSecretIndex] ?? 0) & 0x0f)
  : (this.enc.activeKeyId & 0x0f);

if (this.enc.activeKeyId !== null && this.enc.activeKeyId !== undefined) {
  if (this.enc.activeKeyId < 0 || this.enc.activeKeyId > 15) {
    throw codecError('RN_CODEC_CONFIG', 'activeKeyId must be 0..15');
  }
  if ((this.enc.enabled || this.enc.required) && !this.enc.secrets[this._sendSecretIndex]) {
    throw codecError('RN_CODEC_CONFIG', 'missing secret for activeKeyId');
  }
} else {
  if ((this.enc.enabled || this.enc.required) && !this.enc.secrets[0]) {
    throw codecError('RN_CODEC_CONFIG', 'missing secret at secrets[0]');
  }
}


  }

  encode(msg, ctx = {}) {
    if (!msg || typeof msg.p !== 'string') {
      throw codecError('RN_CODEC_ENCODE', 'msg.p must be a string');
    }

    const peer = ctx.peer;

    // Optional: avoid encrypting/sending before handshake validation
    if ((this.enc.enabled || this.enc.required) && this.enc.requireValidated) {
      if (peer && peer.validated === false) {
        // silent drop to match existing patterns
        return null;
      }
    }

    const pathBytes = Buffer.from(msg.p, 'utf8');
    if (pathBytes.length > 0xffff) throw codecError('RN_CODEC_ENCODE', 'path too long');

    const hasId = (msg.i !== null && msg.i !== undefined);
    let id = 0;
    if (hasId) {
      if (!Number.isInteger(msg.i) || msg.i < 0 || msg.i > 0xffffffff) {
        throw codecError('RN_CODEC_ENCODE', 'msg.i must be a uint32');
      }
      id = msg.i >>> 0;
    }

    // Body encoding
    let bodyType = BODY_JSON;
    let bodyBytes = Buffer.alloc(0);

    const d = msg.d;

    if (Buffer.isBuffer(d) || d instanceof Uint8Array) {
      bodyType = BODY_RAW;
      bodyBytes = Buffer.isBuffer(d) ? d : Buffer.from(d);
    } else {
      if (d === undefined) {
        bodyType = BODY_UNDEFINED;
      } else {
        const s = JSON.stringify(d);
        if (typeof s !== 'string') {
          // matches legacy behavior where `d` is omitted when unstringifiable (undefined/function)
          bodyType = BODY_UNDEFINED;
        } else {
          bodyType = BODY_JSON;
          bodyBytes = Buffer.from(s);
        }
      }
    }

    if (bodyType === BODY_JSON && bodyBytes.length > this.maxJsonBytes) {
      throw codecError('RN_CODEC_LIMIT', 'json body too large');
    }


 

    // Optional compression for large JSON bodies (flagged in frame header).
    // Applied BEFORE encryption (better ratio).
    let compressed = false;
    let compBrotli = false;

    if (this.comp && this.comp.enabled && bodyType === BODY_JSON) {
      const willEncrypt = (this.enc.enabled || this.enc.required);

      // If configured, only compress when the frame will be encrypted.
      if (!this.comp.requireEncryption || willEncrypt) {
        // Keep compression bounded to protect the event loop.
        if (bodyBytes.length >= this.comp.minBytes) {
          const peer = ctx && ctx.peer;
          const peerCaps = (peer && typeof peer._rnCodecCaps === 'number') ? peer._rnCodecCaps : 0;
          const brotliNegotiated = (peerCaps & CODEC_CAP_BROTLI) !== 0;

          const minSavings = this.comp.minSavings;

          const tryDeflate = () => {
            if (bodyBytes.length > this.comp.maxSyncBytes) return null;
            try {
              const def = deflateRawSync(bodyBytes, { level: this.comp.level });
              if (def.length + minSavings < bodyBytes.length) {
                return { buf: def, brotli: false };
              }
            } catch {
              // ignore compression failure
            }
            return null;
          };

          const tryBrotli = () => {
            if (!this.comp.allowBrotli) return null;
            if (!brotliNegotiated) return null;
            if (bodyBytes.length < this.comp.brotliMinBytes) return null;
            if (bodyBytes.length > this.comp.brotliMaxSyncBytes) return null;

            try {
              const br = brotliCompressSync(bodyBytes, {
                params: {
                  [ZLIB.BROTLI_PARAM_QUALITY]: this.comp.brotliQuality,
                  [ZLIB.BROTLI_PARAM_MODE]: this.comp.brotliMode,
                  [ZLIB.BROTLI_PARAM_LGWIN]: this.comp.brotliLgwin
                }
              });

              if (br.length + minSavings < bodyBytes.length) {
                return { buf: br, brotli: true };
              }
            } catch {
              // ignore compression failure
            }
            return null;
          };

          let picked = null;

          if (this.comp.algorithm === 'brotli') {
            picked = tryBrotli() || tryDeflate();
          } else if (this.comp.algorithm === 'auto') {
            picked = tryBrotli() || tryDeflate();
          } else {
            // 'deflateRaw'
            picked = tryDeflate();
          }

          if (picked) {
            bodyBytes = picked.buf;
            compressed = true;
            compBrotli = picked.brotli;
          }
        }
      }
    }



    // Payload layout:
    // u16 pathLen, pathBytes, [u32 id], u8 bodyType, u32 bodyLen, bodyBytes
    const payloadLen =
      2 + pathBytes.length +
      (hasId ? 4 : 0) +
      1 + 4 + bodyBytes.length;

    const payload = Buffer.allocUnsafe(payloadLen);
    let off = 0;

    payload.writeUInt16BE(pathBytes.length, off); off += 2;
    pathBytes.copy(payload, off); off += pathBytes.length;

    if (hasId) {
      payload.writeUInt32BE(id, off); off += 4;
    }

    payload.writeUInt8(bodyType, off); off += 1;
    payload.writeUInt32BE(bodyBytes.length >>> 0, off); off += 4;

    if (bodyBytes.length) {
      bodyBytes.copy(payload, off); off += bodyBytes.length;
    }

   

    // Header
const header = Buffer.allocUnsafe(HEADER_LEN);
header[0] = MAGIC0;
header[1] = MAGIC1;
header[2] = VERSION;

const useEnc = (this.enc.enabled || this.enc.required);

// seq is always present; used for nonce/replay only when encrypted
const st = getPeerCodecState(peer);
const seq = st ? (st.sendSeq >>> 0) : 0;
if (st) st.sendSeq = ((st.sendSeq + 1) >>> 0);

// Key id semantics:
// - legacy: activeKeyId provided => keyId == secretIndex
// - rotation-friendly: activeKeyId omitted => keyId derived from secrets[0]
const keyId = (this._sendKeyId & 0x0f) >>> 0;


let baseFlags = 0;
if (hasId) baseFlags |= BASE_FLAG_HAS_ID;
if (compressed) baseFlags |= BASE_FLAG_COMPRESSED;
if (compBrotli) baseFlags |= BASE_FLAG_COMP_BROTLI;
if (useEnc) baseFlags |= BASE_FLAG_ENCRYPTED;


header[3] = ((keyId << 4) | (baseFlags & 0x0f)) & 0xff;
header.writeUInt32BE(seq >>> 0, 4);


    if (!useEnc) {
      const out = Buffer.allocUnsafe(HEADER_LEN + payload.length);
      header.copy(out, 0);
      payload.copy(out, HEADER_LEN);
      return out;
    }

    // Encrypt
    const salt = pickSalt(peer, this.enc.bindHandshake);
    if (salt == null) {
      throw codecError('RN_CODEC_CONFIG', 'handshake-bound encryption requires session salt');
    }

    // stabilize salt choice for this peer (so "prefer" doesn't flip later)
    if (st && !st.salt) st.salt = salt;


    const secretIndex = this._sendSecretIndex >>> 0;
const secret = this.enc.secrets[secretIndex];
if (!secret) throw codecError('RN_CODEC_CONFIG', 'missing secret for send key');

// cache derived keys per peer + secretIndex
let keys = st ? st.keysBySecret?.[secretIndex] : null;
if (st && (!keys || st.salt !== salt)) {
  // If salt changes for this peer, reset cache + replay (new session semantics)
  if (st.salt !== salt) {
    st.keysBySecret = [];
    st.rxReplay.reset();
    st.salt = salt;
  }
  keys = deriveKeysForRole(secret, salt, this.enc.algorithm, this.role);
  st.keysBySecret[secretIndex] = keys;
} else if (!keys) {
  keys = deriveKeysForRole(secret, salt, this.enc.algorithm, this.role);
}


   

    const nonce = Buffer.allocUnsafe(12);
    keys.sendNoncePrefix.copy(nonce, 0);
    nonce.writeUInt32BE(seq >>> 0, 8);

    const cipher = createCipheriv(this.enc.algorithm, keys.sendKey, nonce, { authTagLength: TAG_LEN });
    cipher.setAAD(header);

    const c1 = cipher.update(payload);
    const c2 = cipher.final();
    const tag = cipher.getAuthTag();

    const out = Buffer.allocUnsafe(HEADER_LEN + c1.length + c2.length + tag.length);
    let o = 0;
    header.copy(out, o); o += HEADER_LEN;
    c1.copy(out, o); o += c1.length;
    c2.copy(out, o); o += c2.length;
    tag.copy(out, o);

    return out;
  }

  decode(buf, ctx = {}) {
    const peer = ctx.peer;

    if (!buf || buf.length === 0) throw codecError('RN_CODEC_FRAME', 'empty payload');

    // Legacy JSON fallback
    if (!isFrame(buf)) {
      if (!this.allowLegacyJson) throw codecError('RN_CODEC_FRAME', 'non-frame payload rejected');
      return this.json.decode(buf);
    }

    if (buf.length < HEADER_LEN) throw codecError('RN_CODEC_FRAME', 'frame too short');

    const flags = buf[3] & 0xff;
    const keyId = (flags >>> 4) & 0x0f;
    const baseFlags = flags & 0x0f;

    const encrypted = (baseFlags & BASE_FLAG_ENCRYPTED) !== 0;
const hasId = (baseFlags & BASE_FLAG_HAS_ID) !== 0;
const compressed = (baseFlags & BASE_FLAG_COMPRESSED) !== 0;

const brotli = compressed && ((baseFlags & BASE_FLAG_COMP_BROTLI) !== 0);



    // const encrypted = (baseFlags & BASE_FLAG_ENCRYPTED) !== 0;
    // const hasId = (baseFlags & BASE_FLAG_HAS_ID) !== 0;

    const seq = buf.readUInt32BE(4) >>> 0;
    const header = buf.subarray(0, HEADER_LEN);

    let payload = null;

    if (!encrypted) {
      if (this.enc.required) throw codecError('RN_CODEC_CONFIG', 'plaintext frames not allowed');
      payload = buf.subarray(HEADER_LEN);
    } else {
      if (!this.enc.enabled && !this.enc.required) throw codecError('RN_CODEC_CONFIG', 'encrypted frame received but encryption disabled');

      // Optional: avoid decrypting before handshake validation
      if (this.enc.requireValidated) {
        if (peer && peer.validated === false) {
          throw codecError('RN_CODEC_DECRYPT', 'peer not validated');
        }
      }

      if (buf.length < HEADER_LEN + TAG_LEN) throw codecError('RN_CODEC_FRAME', 'encrypted frame too short');

      const st = getPeerCodecState(peer);
      if (st && st.rxReplay && !st.rxReplay.wouldAccept(seq)) {
        throw codecError('RN_CODEC_REPLAY', 'replay/too old');
      }

      const salt = pickSalt(peer, this.enc.bindHandshake);
      if (salt == null) {
        throw codecError('RN_CODEC_CONFIG', 'handshake-bound encryption requires session salt');
      }


      // Resolve candidate secrets for this keyId.
// - New (rotation-friendly): use keyIdMap (derived ids) when activeKeyId is omitted
// - Legacy compatibility: optionally also try secrets[keyId] (index-style ids)
const candidates = [];

if (this.enc.acceptLegacyKeyIdIndex && this.enc.secrets[keyId]) {
  candidates.push(keyId);
}

const mapped = this.enc.keyIdMap?.[keyId];
if (mapped && mapped.length) {
  for (let i = 0; i < mapped.length; i++) {
    const idx = mapped[i];
    if (idx !== keyId) candidates.push(idx);
  }
}

if (candidates.length === 0) {
  throw codecError('RN_CODEC_CONFIG', 'missing secret for keyId');
}

// If salt changes for this peer, reset key cache + replay (new session semantics)
if (st && st.salt !== salt) {
  st.keysBySecret = [];
  st.rxReplay.reset();
  st.salt = salt;
}

// stabilize salt choice for this peer (so "prefer" doesn't flip later)
if (st && !st.salt) st.salt = salt;

const tag = buf.subarray(buf.length - TAG_LEN);
const ciphertext = buf.subarray(HEADER_LEN, buf.length - TAG_LEN);

let lastErr = null;
payload = null;

for (let i = 0; i < candidates.length && i < this.enc.maxKeyAttempts; i++) {
  const secretIndex = candidates[i] >>> 0;
  const secret = this.enc.secrets[secretIndex];
  if (!secret) continue;

  // derive/cache per peer + secretIndex
  let keys = st ? st.keysBySecret?.[secretIndex] : null;
  if (!keys) {
    keys = deriveKeysForRole(secret, salt, this.enc.algorithm, this.role);
    if (st) {
      if (!st.keysBySecret) st.keysBySecret = [];
      st.keysBySecret[secretIndex] = keys;
    }
  }

  const nonce = Buffer.allocUnsafe(12);
  keys.recvNoncePrefix.copy(nonce, 0);
  nonce.writeUInt32BE(seq >>> 0, 8);

  try {
    const decipher = createDecipheriv(this.enc.algorithm, keys.recvKey, nonce, { authTagLength: TAG_LEN });
    decipher.setAAD(header);
    decipher.setAuthTag(tag);

    const p1 = decipher.update(ciphertext);
    const p2 = decipher.final();
    payload = (p2.length ? Buffer.concat([p1, p2]) : p1);

    lastErr = null;
    break;
  } catch (e) {
    lastErr = e;
    payload = null;
  }
}

if (!payload) {
  throw codecError('RN_CODEC_DECRYPT', 'aead decrypt failed');
}

// Mark replay only after successful auth
if (st && st.rxReplay) {
  st.rxReplay.mark(seq);
}


    }

    // Parse inner payload
    if (!payload || payload.length < 2) throw codecError('RN_CODEC_FRAME', 'payload too short');

    let off = 0;

    const pathLen = payload.readUInt16BE(off); off += 2;
    if (payload.length < off + pathLen) throw codecError('RN_CODEC_FRAME', 'bad path length');

    const path = payload.toString('utf8', off, off + pathLen);
    off += pathLen;

    let id = null;
    if (hasId) {
      if (payload.length < off + 4) throw codecError('RN_CODEC_FRAME', 'missing id');
      id = payload.readUInt32BE(off) >>> 0;
      off += 4;
    }

    if (payload.length < off + 1 + 4) throw codecError('RN_CODEC_FRAME', 'missing body header');

    const bodyType = payload.readUInt8(off); off += 1;
    const bodyLen = payload.readUInt32BE(off) >>> 0; off += 4;

    if (payload.length < off + bodyLen) throw codecError('RN_CODEC_FRAME', 'bad body length');
    const bodyBuf = payload.subarray(off, off + bodyLen);
    off += bodyLen;

    if (off !== payload.length) throw codecError('RN_CODEC_FRAME', 'trailing bytes');

    let body;

if (bodyType === BODY_RAW) {
  if (compressed) throw codecError('RN_CODEC_FRAME', 'compressed raw bodies are not supported');
  body = bodyBuf;

} else if (bodyType === BODY_UNDEFINED) {
  if (compressed) throw codecError('RN_CODEC_FRAME', 'compressed undefined body is invalid');
  if (bodyLen !== 0) throw codecError('RN_CODEC_FRAME', 'undefined body must have len=0');
  body = undefined;

} else if (bodyType === BODY_JSON) {
  let jsonBuf = bodyBuf;

   if (compressed) {
    // If requireEncryption is true, never inflate plaintext input (default when encryption is enabled).
    if (this.comp.requireEncryption && !encrypted) {
      throw codecError('RN_CODEC_CONFIG', 'compressed plaintext frames not allowed');
    }

    const maxOut = this.comp.maxInflateBytes;

    try {
      if (brotli) {
        if (!this.comp.allowBrotli) throw codecError('RN_CODEC_CONFIG', 'brotli disabled');
        jsonBuf = brotliDecompressSync(bodyBuf, { maxOutputLength: maxOut + 1 });
      } else {
        // Keep legacy behavior; try bounded output if supported, else fall back.
        try {
          jsonBuf = inflateRawSync(bodyBuf, { maxOutputLength: maxOut + 1 });
        } catch {
          jsonBuf = inflateRawSync(bodyBuf);
        }
      }
    } catch (e) {
      if (e && typeof e.code === 'string' && e.code.startsWith('RN_CODEC_')) throw e;
      throw codecError('RN_CODEC_DECODE', brotli ? 'brotliDecompress failed' : 'inflate failed');
    }

    if (jsonBuf.length > maxOut) {
      throw codecError('RN_CODEC_LIMIT', 'inflated json body too large');
    }
  }


  if (jsonBuf.length > this.maxJsonBytes) throw codecError('RN_CODEC_LIMIT', 'json body too large');

  try {
    body = JSON.parse(jsonBuf.toString());
  } catch {
    throw codecError('RN_CODEC_JSON', 'json body parse failed');
  }

} else {
  throw codecError('RN_CODEC_FRAME', 'unknown body type');
}


  

    const out = { p: path, d: body };
    if (id !== null && id !== undefined) out.i = id;
    return out;
  }
}

/**
 * Factory: create a codec instance.
 *
 * options:
 *  - mode: 'json' | 'frame' | 'auto'
 *  - allowLegacyJson: booleanconst enc = normalizeEncryptionOptions(
 *  - limits: { maxJsonBytes }
 *   *  - encryption: { enabled, required, algorithm, secrets|secret, activeKeyId?, bindHandshake, requireValidated, replayWindow, acceptLegacyKeyIdIndex, maxKeyAttempts }
 *  - compression: { enabled, minBytes, maxSyncBytes, level, minSavings, maxInflateBytes, requireEncryption? }
 *
 * @param {Object} options
 *
 * role: 'server' | 'client'
 */
export function createCodec(options = {}, role = 'server') {
  const limits = options.limits ?? {};
  const mode = options.mode ?? 'json';


  const enc = normalizeEncryptionOptions(options.encryption ?? {});
const comp = normalizeCompressionOptions(options.compression ?? {});
const allowLegacyJson = options.allowLegacyJson !== false;

// If encryption OR compression is enabled/required, framing is mandatory.
const effectiveMode = (enc.enabled || enc.required || comp.enabled) ? 'frame' : mode;

if (effectiveMode === 'json') {
  return new JsonCodec(limits);
}

// 'auto' currently behaves like frame+legacy json decode
return new FrameCodec(
  { allowLegacyJson, limits, encryption: enc, compression: comp },
  role === 'client' ? 'client' : 'server'
);


 
}
