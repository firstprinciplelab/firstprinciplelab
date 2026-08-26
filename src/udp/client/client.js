'use strict';

// src/udp/client/client.js

import { createSocket } from 'node:dgram';
import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import { Peer } from '../skins/reliable/peer.js';
import { readHeader, writeHeader } from '../protocol/header.js';
import {
  PACKET_TYPES,
  HEADER_SIZE,
  ACK_MASK_SIZE,
  DEFAULTS,
  HANDSHAKE_VERSION,
  HANDSHAKE_NONCE_SIZE,
  COOKIE_SIZE
} from '../protocol/opcodes.js';
import { globalPool } from '../utils/buffer-pool.js';
import { createCodec, deriveSessionSalt } from '../protocol/codec/index.js';



export class RawNodeClient extends EventEmitter {
  constructor(options = {}) {
    super();
        this.options = {
      timeout: 5000,
      keepAlive: 2000,
      reconnect: true,
      maxRetries: 5,

      // NEW: peer flush tick (client must tick reliability)
      tickIntervalMs: options.tickIntervalMs || 25,
      idleTimeoutMs: options.idleTimeoutMs || 10000,

      // Cookie-handshake retry while connecting (UDP loss is normal)
      handshakeRetryMs: options.handshakeRetryMs || 300,

      // Message codec layer (pluggable framing + optional AEAD)
      codec: {
        mode: options.codec?.mode ?? 'json',
        allowLegacyJson: options.codec?.allowLegacyJson !== false,
        encryption: options.codec?.encryption
      },

      ...options
    };

    // Create codec instance once
    this.codec = createCodec(
      { ...this.options.codec, limits: { maxJsonBytes: this.options.codec?.limits?.maxJsonBytes ?? 64 * 1024 } },
      'client'
    );

    this.socket = createSocket('udp4');


    this.peer = null;

    this.connected = false;
    this.host = null;
    this.port = null;

        // Handshake state (cookie handshake v1)
    this.validated = false;
    this._hsNonce = null;
    this._hsCookie = null;
    this._hsRetryTimer = null;
    this._hsState = 'DISCONNECTED';


    // RPC state
    this.requests = new Map(); // requestId -> { resolve, reject, timeoutId }
    this.requestId = 0;

    // Timers
    this._heartbeatTimer = null;
    this._connectTimeout = null;
    this._flushTimer = null;
    this._reconnectRetries = 0;

    this._bindSocketEvents();
  }

  connect(host, port) {
    this.host = host;
    this.port = port;


        // If the socket was closed (disconnect/reconnect), recreate it and re-bind listeners.
    if (!this.socket) {
      this.socket = createSocket('udp4');
      this._bindSocketEvents();
    }


    // Create peer session (client side)
        // Create peer session (client side)
    this.peer = new Peer(
      host,
      port,
      (buf, p, a) => this.socket.send(buf, p, a),
      {
        ...DEFAULTS,
        ...this.options.peer
      }
    );

    // Reset optional session binding + per-peer codec cache on (re)connect
    this.peer._sessionSalt = null;
    if (this.peer.__rnCodec) delete this.peer.__rnCodec;


    // Start flush tick (critical for retransmits + ACK coalescing)
    clearInterval(this._flushTimer);
    this._flushTimer = setInterval(() => {
      if (this.peer) this.peer.flush(Date.now());
    }, this.options.tickIntervalMs);
    this._flushTimer.unref?.();

    // Basic handshake ping (legacy-compatible)
       // Cookie handshake v1 (stateless, anti-amplification ready)
    this._hsNonce = randomBytes(HANDSHAKE_NONCE_SIZE);
    this._hsCookie = null;
    this._hsState = 'CONNECTING';
    this.validated = false;

    this._sendHandshake();

    clearInterval(this._hsRetryTimer);
    this._hsRetryTimer = setInterval(() => {
      if (this.connected) return;
      this._sendHandshake(this._hsCookie);
    }, this.options.handshakeRetryMs);
    this._hsRetryTimer.unref?.();


    // Connect timeout
    clearTimeout(this._connectTimeout);
    this._connectTimeout = setTimeout(() => {

      if (!this.connected) {
        this.emit('error', new Error('UDP handshake timeout'));
        if (this.options.reconnect) this._scheduleReconnect();
      }
    }, this.options.timeout);

    return this;
  }

  disconnect() {
    this.connected = false;
    this.validated = false;

    // Reset cookie-handshake state (prevents zombie retries)
    this._hsNonce = null;
    this._hsCookie = null;
    this._hsState = 'DISCONNECTED';

    clearTimeout(this._connectTimeout);
    clearInterval(this._heartbeatTimer);
    clearInterval(this._flushTimer);

    clearInterval(this._hsRetryTimer);
    this._hsRetryTimer = null;

    // Tear down reliability state
    this.peer?.destroy?.();
    this.peer = null;

    // Close socket and drop reference so connect() can recreate cleanly.
    const sock = this.socket;
    this.socket = null;
    try { sock?.close(); } catch {}

    // Reject pending RPCs
    for (const [id, r] of this.requests) {
      clearTimeout(r.timeoutId);
      r.reject(new Error('Disconnected'));
      this.requests.delete(id);
    }

    this.emit('disconnect');
  }


   send(path, data, reliable = true) {
    if (!this.peer) return;

    let buf;
    try {
      buf = this.codec.encode({ p: path, d: data }, { peer: this.peer });
    } catch (err) {
      this.emit('error', err);
      return;
    }

    if (!buf) return;
    this.peer.send(buf, reliable);
  }


   request(path, data, reliable = true) {
    const id = (++this.requestId) >>> 0;

    return new Promise((resolve, reject) => {
      if (!this.peer) {
        reject(new Error('Not connected'));
        return;
      }

      let buf;
      try {
        buf = this.codec.encode({ p: path, d: data, i: id }, { peer: this.peer });
      } catch (err) {
        reject(err);
        return;
      }

      if (!buf) {
        reject(new Error('Request blocked by codec (e.g. not validated / missing keys)'));
        return;
      }

      const timeoutId = setTimeout(() => {
        this.requests.delete(id);
        reject(new Error('Request timeout'));
      }, this.options.timeout);

      this.requests.set(id, { resolve, reject, timeoutId });
      this.peer.send(buf, reliable);
    });
  }


  _bindSocketEvents() {
    this.socket.on('message', (msg) => {
      const packet = readHeader(msg);
      if (!packet) return;

      const now = Date.now();

      
      if (!this.peer) return;
      this.peer.handleRemoteAck(packet.ack, now);


      // Handshake frames are handled before treating the connection as established.
      if (packet.type === PACKET_TYPES.HANDSHAKE) {
        this._handleHandshakePacket(packet);
        return;
      }

      // Legacy: any non-handshake traffic indicates reachability.
      if (!this.connected) {
        this._markConnected(true);
      }


      if (packet.type === PACKET_TYPES.ACK) {
        let mask = 0;
        if (packet.payload && packet.payload.length >= ACK_MASK_SIZE) {
          mask = packet.payload.readUInt32BE(0);
        }
        this.peer.handleAck(packet.ack, mask, now);
        return;
      }

      if (packet.type === PACKET_TYPES.FRAGMENT) {
        const messages = this.peer.handleFragment(packet.seq, packet.payload, now);
        for (const full of messages) this._handleMessage(full);
        return;
      }

      if (packet.type === PACKET_TYPES.RELIABLE) {
        const messages = this.peer.handleReliable(packet.seq, packet.payload, now);
        for (const pl of messages) this._handleMessage(pl);
        return;
      }

      if (packet.type === PACKET_TYPES.UNRELIABLE) {
        this._handleMessage(packet.payload);
      }
    });

       // Capture the socket instance this listener is bound to (prevents old-close events
    // from clobbering state if a new socket is created during reconnect).
    const _sock = this.socket;

    this.socket.on('close', () => {
      // If we already swapped to a new socket, ignore this close event.
      if (this.socket && this.socket !== _sock) return;

      this.connected = false;
      this.validated = false;

      // Stop timers (in case close happened unexpectedly and disconnect() wasn't called)
      clearTimeout(this._connectTimeout);
      clearInterval(this._heartbeatTimer);
      clearInterval(this._flushTimer);

      // Stop handshake retry loop & reset handshake state
      clearInterval(this._hsRetryTimer);
      this._hsRetryTimer = null;
      this._hsNonce = null;
      this._hsCookie = null;
      this._hsState = 'DISCONNECTED';

      // Tear down peer reliability state
      this.peer?.destroy?.();
      this.peer = null;

      // Reject pending RPCs (prevents hanging promises on unexpected close)
      for (const [id, r] of this.requests) {
        clearTimeout(r.timeoutId);
        r.reject(new Error('Disconnected'));
        this.requests.delete(id);
      }

      // Prevent accidental sends on a closed socket (connect() will recreate)
      this.socket = null;

      if (this.options.reconnect) this._scheduleReconnect();
    });



    

    this.socket.on('error', (err) => {
      this.emit('error', err);
    });
  }


    _sendHandshake(cookie = null) {
    if (!this.socket || !this.host || !this.port || !this._hsNonce) return;

    // const extra = cookie ? COOKIE_SIZE : 0;
    // const buf = globalPool.alloc(HEADER_SIZE + 1 + HANDSHAKE_NONCE_SIZE + extra);

    // writeHeader(buf, PACKET_TYPES.HANDSHAKE, 0, 0);
    // buf.writeUInt8(HANDSHAKE_VERSION, HEADER_SIZE);
    // this._hsNonce.copy(buf, HEADER_SIZE + 1);

    // if (cookie) {
    //   cookie.copy(buf, HEADER_SIZE + 1 + HANDSHAKE_NONCE_SIZE);
    // }

    // this.socket.send(buf, this.port, this.host);

        const localCaps = (this.codec && typeof this.codec.caps === 'number') ? (this.codec.caps & 0xff) : 0;
    const cookieBytes = cookie ? COOKIE_SIZE : 0;
    const extra = cookieBytes + 1; // +1 for caps

    const buf = globalPool.alloc(HEADER_SIZE + 1 + HANDSHAKE_NONCE_SIZE + extra);

    writeHeader(buf, PACKET_TYPES.HANDSHAKE, 0, 0);
    buf.writeUInt8(HANDSHAKE_VERSION, HEADER_SIZE);
    this._hsNonce.copy(buf, HEADER_SIZE + 1);

    if (cookie) {
      cookie.copy(buf, HEADER_SIZE + 1 + HANDSHAKE_NONCE_SIZE);
    }

    // Advertise local codec capabilities (u8 bitmask)
    buf.writeUInt8(localCaps, HEADER_SIZE + 1 + HANDSHAKE_NONCE_SIZE + cookieBytes);

    this.socket.send(buf, this.port, this.host);

  }

  _handleHandshakePacket(packet) {
    const payload = packet.payload;

    // Header-only handshake response => legacy server ack
    if (!payload || payload.length === 0) {
      this.validated = true;
      this._markConnected(true);
      return;
    }

    if (payload.length < 1 + HANDSHAKE_NONCE_SIZE) return;
    const version = payload.readUInt8(0);
    if (version !== HANDSHAKE_VERSION) return;

    const nonce = payload.subarray(1, 1 + HANDSHAKE_NONCE_SIZE);
    if (!this._hsNonce || !nonce.equals(this._hsNonce)) return;

    // Challenge: version + nonce + cookie
    if (payload.length >= 1 + HANDSHAKE_NONCE_SIZE + COOKIE_SIZE) {
      const cookie = payload.subarray(1 + HANDSHAKE_NONCE_SIZE, 1 + HANDSHAKE_NONCE_SIZE + COOKIE_SIZE);
      this._hsCookie = Buffer.from(cookie); // persist for retries
      this._hsState = 'CHALLENGE';
      this._sendHandshake(this._hsCookie);
      return;
    }

        // Accept: version + nonce (+optional caps byte; no cookie)
    const localCaps = (this.codec && typeof this.codec.caps === 'number') ? (this.codec.caps & 0xff) : 0;
    const serverCaps = (payload.length >= 1 + HANDSHAKE_NONCE_SIZE + 1)
      ? payload.readUInt8(1 + HANDSHAKE_NONCE_SIZE)
      : 0;

    if (this.peer) {
      this.peer._rnCodecLocalCaps = localCaps;
      this.peer._rnCodecRemoteCaps = serverCaps;
      this.peer._rnCodecCaps = (localCaps & serverCaps);
    }

          this.validated = true;

      // If we completed the cookie handshake, bind a per-session salt for optional AEAD.
      if (this.peer && this._hsNonce && this._hsCookie) {
        const salt = deriveSessionSalt(this._hsNonce, this._hsCookie);
        if (salt) {
          this.peer._sessionSalt = salt;
          if (this.peer.__rnCodec) delete this.peer.__rnCodec;
        }
      }

      this._hsCookie = null;
      this._hsState = 'CONNECTED';
      this._markConnected(true);
      return;

  }

  _markConnected(validated = true) {
    if (this.connected) return;

    this.connected = true;
    this.validated = !!validated;

    clearTimeout(this._connectTimeout);
    clearInterval(this._hsRetryTimer);
    this._hsRetryTimer = null;

    this._startHeartbeat();
    this.emit('connect');
    if (this.validated) this.emit('validated');
  }


   _handleMessage(payloadBuf) {
    if (!payloadBuf || payloadBuf.length === 0) return;

    let msg;
    try {
      msg = this.codec.decode(payloadBuf, { peer: this.peer });
    } catch {
      return;
    }

    if (!msg || typeof msg.p !== 'string') return;

    // Is this an RPC response?
    if (msg.i !== undefined && msg.i !== null) {
      const entry = this.requests.get(msg.i);
      if (entry) {
        clearTimeout(entry.timeoutId);
        this.requests.delete(msg.i);
        entry.resolve(msg.d);
        return;
      }
    }

    this.emit('message', msg.p, msg.d);
  }


  _startHeartbeat() {
    clearInterval(this._heartbeatTimer);
    this._heartbeatTimer = setInterval(() => {
      if (!this.connected) return;
      const buf = globalPool.alloc(5);
      writeHeader(buf, PACKET_TYPES.HEARTBEAT, 0, 0);
      this.socket.send(buf, this.port, this.host);
    }, this.options.keepAlive);

    this._heartbeatTimer.unref?.();
  }

  _scheduleReconnect() {
    if (this._reconnectRetries >= this.options.maxRetries) return;
    this._reconnectRetries++;

    setTimeout(() => {
      this.connect(this.host, this.port);
    }, 500);
  }
}
