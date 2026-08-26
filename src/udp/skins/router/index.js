 'use strict';

// src/udp/skins/router/app.js

import { RawNodeServer } from '../../core/server.js';
import { SessionStore } from '../reliable/session-store.js';
import { PACKET_TYPES } from '../../protocol/opcodes.js';

export class App {
  constructor(options = {}) {
    // 1. Initialize the Core Engine
    this.server = new RawNodeServer(options);

    // 2. Initialize the Reliability Layer
    this.sessions = new SessionStore(this.server);

    // 3. Initialize the Router State
    this.routes = new Map();       // Map<"path", callback>
    this.middlewares = [];         // Array<middlewareFn>

    // 4. Bind the Glue
    this._init();
  }

  /**
   * Internal wiring: Connects Core events to Router logic.
   * @private
   */
  _init() {
    this.server.on('packet', (packet, rinfo) => {
      this._handlePacket(packet, rinfo);
    });

    this.server.on('error', (err) => {
      console.error('UDP Server Error:', err);
    });
  }

  /**
   * Define a message handler (Route).
   * @param {string} path - The event name (e.g., 'message')
   * @param {Function} handler - (req, res) => {}
   */
  on(path, handler) {
    this.routes.set(path, handler);
  }

  /**
   * Add middleware to the pipeline.
   * @param {Function} fn - (req, res, next) => {}
   */
  use(fn) {
    this.middlewares.push(fn);
  }

  /**
   * Start the server.
   * @param {number} port
   */
  async listen(port) {
    await this.server.bind(port);
  }

  /**
   * THE DISPATCHER
   * Handles the lifecycle of an incoming packet.
   */
  _handlePacket(packet, rinfo) {
    const { type, seq, ack, payload } = packet;

    // A. Get the Peer Session
    const peer = this.sessions.get(rinfo);

    // B. Handle ACKs (Internal Logic)
    if (type === PACKET_TYPES.ACK) {
      peer.handleAck(ack);
      return;
    }

    // C. Handle Fragments (New Logic)
    if (type === PACKET_TYPES.FRAGMENT) {
      // Pass to peer to attempt reassembly.
      // Returns Buffer if complete, null if still waiting for parts.
      const completePayload = peer.handleFragment(seq, payload);

      if (completePayload) {
        // Success! We have the full message. Process it.
        this._processMessage(completePayload, rinfo, peer);
      }
      return;
    }

    // D. Handle Standard Data (Reliable or Unreliable)
    if (type === PACKET_TYPES.RELIABLE || type === PACKET_TYPES.UNRELIABLE) {

      // Reliability Check: Is this a duplicate?
      if (type === PACKET_TYPES.RELIABLE) {
        const isNew = peer.handleReliable(seq);
        if (!isNew) return; // Drop duplicates
      }

      // Process the payload
      this._processMessage(payload, rinfo, peer);
    }
  }

  /**
   * THE BUSINESS LOGIC (Extracted to avoid duplication)
   * This takes a final, clean buffer (whether from one packet or many fragments)
   * and runs the router logic.
   */
  _processMessage(payloadBuffer, rinfo, peer) {
    // 1. Parse JSON
    let msg;
    try {
      msg = JSON.parse(payloadBuffer.toString());
    } catch (e) {
      // If parsing fails, we drop it.
      // In production, you might emit a 'clientError' event here.
      return;
    }

    // 2. Request Object Construction
    const req = {
      path: msg.p,       // "login", "chat", etc.
      body: msg.d,       // The actual data object
      rinfo,             // IP/Port details
      peer               // Access to the connection session
    };

    // 3. Response Object Construction
    const res = {
      send: (path, data, reliable = true) => {
        const outPayload = JSON.stringify({ p: path, d: data });
        // NOTE: peer.send() now automatically handles fragmentation
        // if outPayload is too large. We don't need to worry about it here.
        peer.send(Buffer.from(outPayload), reliable);
      }
    };

    // 4. Execution: Run Middleware -> Route
    this._runMiddleware(0, req, res);
  }

  /**
   * Recursive Middleware Executor
   */
  _runMiddleware(index, req, res) {
    if (index < this.middlewares.length) {
      // Run next middleware
      const mw = this.middlewares[index];
      // mw(req, res, nextFunction)
      mw(req, res, () => this._runMiddleware(index + 1, req, res));
    } else {
      // End of middleware, look for route handler
      const handler = this.routes.get(req.path);
      if (handler) {
        handler(req.body, res);
      } else {
        // Optional: '404' logging
        // console.warn(`No route found for: ${req.path}`);
      }
    }
  }
}
