'use strict';

// src/udp/skins/reliable/peer.js

import { randomBytes } from 'node:crypto';
import {
  PACKET_TYPES,
  HEADER_SIZE,
  MAX_CHUNK_SIZE,
  FRAGMENT_HEADER_SIZE,
  ACK_MASK_SIZE,
  DEFAULTS
} from '../../protocol/opcodes.js';
import { writeHeader } from '../../protocol/header.js';
import { globalPool } from '../../utils/buffer-pool.js';
import { ReassemblyBucket } from '../../utils/reassembly.js';

/**
 * 16-bit sequence helpers (wrap-around safe)
 */
function seqAdd(seq, inc) {
  return (seq + inc) & 0xffff;
}
function seqDiff(a, b) {
  return (a - b) & 0xffff;
}
function seqNewer(a, b) {
  const d = seqDiff(a, b);
  return d !== 0 && d < 0x8000;
}
function seqOlderOrEqual(a, b) {
  return a === b || !seqNewer(a, b);
}

export class Peer {
  constructor(address, port, sendCallback, options = {}) {
    this.address = address;
    this.port = port;
    this._send = sendCallback;

    const defaults = DEFAULTS || {};

    this.options = {
      // Transport sizing
      maxChunkSize: options.maxChunkSize ?? defaults.maxChunkSize ?? MAX_CHUNK_SIZE,
      maxMessageSize: options.maxMessageSize ?? defaults.maxMessageSize ?? (256 * 1024),

      // Reliability
      maxPending: options.maxPending ?? defaults.maxPending ?? 256,
      maxQueue: options.maxQueue ?? defaults.maxQueue ?? 2048,
      maxRetries: options.maxRetries ?? defaults.maxRetries ?? 8,
      initialRto: options.initialRto ?? defaults.initialRto ?? 200,
      minRto: options.minRto ?? defaults.minRto ?? 60,
      maxRto: options.maxRto ?? defaults.maxRto ?? 2000,

      // RX ordering / ACK
      ackDelay: options.ackDelay ?? defaults.ackDelay ?? 15,
      reorderWindow: options.reorderWindow ?? defaults.reorderWindow ?? 64,

      // Reassembly
      reassemblyTimeout: options.reassemblyTimeout ?? defaults.reassemblyTimeout ?? 5000,
      maxReassemblyBuckets: options.maxReassemblyBuckets ?? defaults.maxReassemblyBuckets ?? 128,
      maxReassemblyParts: options.maxReassemblyParts ?? defaults.maxReassemblyParts ?? 256,
      maxReassemblyBytes: options.maxReassemblyBytes ?? defaults.maxReassemblyBytes ?? (256 * 1024),

      hooks: options.hooks || {}
    };

    // Gate (router can enforce handshake)
        // Gate (router can enforce handshake)
    this.validated = false;

    // Pre-auth amplification accounting (used by router when handshake is enabled).
    // This is intentionally approximate and reset once validated.
    this._ampIn = 0;
    this._ampOut = 0;


        // Negotiated codec capabilities (handshake v1)
    // Bitmask: see protocol/codec/index.js (CODEC_CAP_*)
    this._rnCodecLocalCaps = 0;
    this._rnCodecRemoteCaps = 0;
    this._rnCodecCaps = 0;



    // Outgoing sequence
    this.localSeq = 1;

    // In-flight reliable packets
    this.pending = new Map(); // Map<seq, { buffer, sentAt, nextAt, retries }>

    // Outbound queue when window is full
    this.sendQueue = [];

    // RTT / RTO estimation (RFC6298-ish)
    this.srtt = 0;
    this.rttvar = 0;
    this.rto = this.options.initialRto;

    // Incoming ordering state
    this.rxNext = 1;              // next expected seq
    this.rxBuffer = new Map();    // Map<seq, Buffer|null> (out-of-order store)

    // Fragment reassembly
    this.reassembly = new ReassemblyBucket({
      timeoutMs: this.options.reassemblyTimeout,
      maxBuckets: this.options.maxReassemblyBuckets,
      maxParts: this.options.maxReassemblyParts,
      maxBytes: this.options.maxReassemblyBytes
    });

    // ACK scheduling
    this.needsAck = false;
    this.ackDueAt = 0;

    // Last traffic timestamp
    this.lastSeen = Date.now();

    // Fragment id counter
    this._fragCounter = randomBytes(2).readUInt16BE(0);
  }

  touch(now = Date.now()) {
    this.lastSeen = now;
  }

   setValidated(validated) {
    this.validated = !!validated;

    // Reset pre-auth amplification counters on state transitions.
    // Router uses these in handshake.mode !== 'off' to prevent reflection/amplification.
    this._ampIn = 0;
    this._ampOut = 0;
  }


  /**
   * Called by router on EVERY inbound packet to process piggyback ACKs (ack field in header).
   */
  handleRemoteAck(ackBase, now = Date.now()) {
    this.handleAck(ackBase, 0, now);
  }

  /**
   * ACK packet handler (supports optional SACK mask payload).
   * @param {number} ackBase - cumulative ack
   * @param {number} mask - u32 bitmask for ackBase+1..ackBase+32
   */
  handleAck(ackBase, mask = 0, now = Date.now()) {
    let didAck = false;

    // 1) Cumulative ACK: ack everything <= ackBase
    for (const [seq, info] of this.pending) {
      if (seqOlderOrEqual(seq, ackBase)) {
        this.pending.delete(seq);
        didAck = true;

        // RTT sample only if first send
        if (info.retries === 0) this._updateRto(now - info.sentAt);
      }
    }

    // 2) Selective ACK beyond ackBase
    if (mask) {
      for (let i = 0; i < 32; i++) {
        if ((mask >>> i) & 1) {
          const seq = seqAdd(ackBase, i + 1);
          const info = this.pending.get(seq);
          if (info) {
            this.pending.delete(seq);
            didAck = true;
            if (info.retries === 0) this._updateRto(now - info.sentAt);
          }
        }
      }
    }

    if (didAck) this._flushSendQueue(now);
  }

  /**
   * Sends a message (Buffer).
   * Returns true if fully sent immediately, false if partially/fully queued.
   */
  send(payload, reliable = true) {
    if (!Buffer.isBuffer(payload)) payload = Buffer.from(payload);

    if (payload.length > this.options.maxMessageSize) {
      throw new Error(
        `UDP message too large (${payload.length} bytes). maxMessageSize=${this.options.maxMessageSize}`
      );
    }

    if (payload.length <= this.options.maxChunkSize) {
      return this._sendOrQueue(
        reliable ? PACKET_TYPES.RELIABLE : PACKET_TYPES.UNRELIABLE,
        payload,
        reliable
      );
    }

    return this._sendFragmented(payload, reliable);
  }

  _sendFragmented(payload, reliable) {
    const maxData = this.options.maxChunkSize - FRAGMENT_HEADER_SIZE;
    if (maxData <= 0) throw new Error('Invalid maxChunkSize: too small for fragment header.');

    const total = Math.ceil(payload.length / maxData);
    if (total > this.options.maxReassemblyParts) {
      throw new Error(`Too many fragments (${total}). Increase maxChunkSize or maxReassemblyParts.`);
    }

    const fragId = this._nextFragId();

    let fullySent = true;
    for (let i = 0; i < total; i++) {
      const start = i * maxData;
      const end = Math.min(payload.length, start + maxData);
      const chunk = payload.subarray(start, end);

      const fragPayload = globalPool.alloc(FRAGMENT_HEADER_SIZE + chunk.length);
      fragPayload.writeUInt16BE(fragId, 0);
      fragPayload.writeUInt8(i, 2);
      fragPayload.writeUInt8(total, 3);
      chunk.copy(fragPayload, FRAGMENT_HEADER_SIZE);

      const ok = this._sendOrQueue(PACKET_TYPES.FRAGMENT, fragPayload, reliable);
      if (!ok) fullySent = false;
    }

    return fullySent;
  }

  _nextFragId() {
    this._fragCounter = (this._fragCounter + 1) & 0xffff;
    return this._fragCounter;
  }

  _sendOrQueue(type, payload, reliable) {
    const now = Date.now();

    if (reliable && this.pending.size >= this.options.maxPending) {
      if (this.sendQueue.length >= this.options.maxQueue) return false;
      this.sendQueue.push({ type, payload, reliable });
      this._needTick();
      return false;
    }

    this._sendPacket(type, payload, reliable, now);
    return true;
  }

  _sendPacket(type, payload, reliable, now) {
    const seq = reliable ? this._nextSeq() : 0;
    const ackBase = this._ackBase();

    const buffer = globalPool.alloc(HEADER_SIZE + payload.length);
    writeHeader(buffer, type, seq, ackBase);
    if (payload.length > 0) payload.copy(buffer, HEADER_SIZE);

    this._send(buffer, this.port, this.address);

    if (reliable) {
      this.pending.set(seq, {
        buffer,
        sentAt: now,
        nextAt: now + this.rto,
        retries: 0
      });
      this._needTick();
    }
  }

  _nextSeq() {
    const seq = this.localSeq;
    this.localSeq = (this.localSeq + 1) & 0xffff;
    return seq;
  }

  _ackBase() {
    return (this.rxNext - 1) & 0xffff;
  }

  /**
   * Receive a RELIABLE packet (ordered delivery).
   * @returns {Buffer[]} delivered payloads (in order)
   */
  handleReliable(seq, payload, now = Date.now()) {
    this.touch(now);
    const delivered = [];

    this._receiveSeq(seq, payload, delivered);
    this._scheduleAck(now);
    this._needTick();

    return delivered;
  }

  /**
   * Receive a FRAGMENT packet.
   * @returns {Buffer[]} 0..n complete reassembled messages (delivered immediately)
   */
  handleFragment(seq, payload, now = Date.now()) {
    this.touch(now);

    // Mark fragment packet received for ordering/ACK, but do not deliver
    this._receiveSeq(seq, null, null);

    if (!payload || payload.length < FRAGMENT_HEADER_SIZE) {
      this._scheduleAck(now);
      this._needTick();
      return [];
    }

    const fragId = payload.readUInt16BE(0);
    const index = payload.readUInt8(2);
    const total = payload.readUInt8(3);
    const chunk = payload.subarray(FRAGMENT_HEADER_SIZE);

    const full = this.reassembly.add(fragId, index, total, chunk, now);

    this._scheduleAck(now);
    this._needTick();

    // bounded cleanup
    this.reassembly.cleanup(now);

    return full ? [full] : [];
  }

  _receiveSeq(seq, payload, delivered) {
    const dist = seqDiff(seq, this.rxNext);

    if (dist === 0) {
      if (delivered && payload) delivered.push(payload);
      this.rxNext = seqAdd(this.rxNext, 1);

      while (this.rxBuffer.has(this.rxNext)) {
        const p = this.rxBuffer.get(this.rxNext);
        this.rxBuffer.delete(this.rxNext);
        if (delivered && p) delivered.push(p);
        this.rxNext = seqAdd(this.rxNext, 1);
      }
      return;
    }

    // Out-of-order within window
    if (dist < this.options.reorderWindow) {
      if (!this.rxBuffer.has(seq)) this.rxBuffer.set(seq, payload);
    }
  }

  _scheduleAck(now) {
    if (this.options.ackDelay <= 0) {
      this._sendAck(now);
      return;
    }

    if (!this.needsAck) {
      this.needsAck = true;
      this.ackDueAt = now + this.options.ackDelay;
    }
  }

  _buildAckMask(ackBase) {
    let mask = 0;
    for (let i = 0; i < 32; i++) {
      const s = seqAdd(ackBase, i + 1);
      if (this.rxBuffer.has(s)) mask |= (1 << i);
    }
    return mask >>> 0;
  }

  _sendAck(now = Date.now()) {
    const ackBase = this._ackBase();
    const mask = this._buildAckMask(ackBase);

    const buf = globalPool.alloc(HEADER_SIZE + ACK_MASK_SIZE);
    writeHeader(buf, PACKET_TYPES.ACK, 0, ackBase);
    buf.writeUInt32BE(mask, HEADER_SIZE);

    this._send(buf, this.port, this.address);

    this.needsAck = false;
    this.ackDueAt = 0;
  }

  _updateRto(sampleRttMs) {
    if (!Number.isFinite(sampleRttMs) || sampleRttMs <= 0) return;
    const rtt = Math.max(1, Math.min(sampleRttMs, 60_000));

    if (this.srtt === 0) {
      this.srtt = rtt;
      this.rttvar = rtt / 2;
    } else {
      const alpha = 1 / 8;
      const beta = 1 / 4;
      this.rttvar = (1 - beta) * this.rttvar + beta * Math.abs(this.srtt - rtt);
      this.srtt = (1 - alpha) * this.srtt + alpha * rtt;
    }

    const rto = this.srtt + Math.max(10, 4 * this.rttvar);
    this.rto = Math.max(this.options.minRto, Math.min(this.options.maxRto, Math.floor(rto)));
  }

  /**
   * Called periodically by SessionStore (server) or by client tick (client).
   * Returns true if still active (pending retransmits / ACK due / queue).
   */
  flush(now = Date.now()) {
    if (this.needsAck && now >= this.ackDueAt) {
      this._sendAck(now);
    }

    if (this.pending.size > 0) {
      for (const [seq, info] of this.pending) {
        if (now < info.nextAt) continue;

        if (info.retries >= this.options.maxRetries) {
          this.pending.delete(seq);
          continue;
        }

        info.retries++;
        info.sentAt = now;
        info.nextAt = now + Math.min(this.options.maxRto, this.rto * (1 << info.retries));

        this._send(info.buffer, this.port, this.address);
      }
    }

    this._flushSendQueue(now);
    this.reassembly.cleanup(now);

    return this.needsAck || this.pending.size > 0 || this.sendQueue.length > 0;
  }

  _flushSendQueue(now) {
    while (this.sendQueue.length > 0 && this.pending.size < this.options.maxPending) {
      const item = this.sendQueue.shift();
      this._sendPacket(item.type, item.payload, item.reliable, now);
    }
  }

  _needTick() {
    const fn = this.options.hooks?.onNeedTick;
    if (typeof fn === 'function') fn(this);
  }

  destroy() {
    this.pending.clear();
    this.sendQueue.length = 0;
    this.rxBuffer.clear();
    this.reassembly.clear();
    this.needsAck = false;
    this.ackDueAt = 0;
  }
}
