// src/bus/Bus.js
import { EventEmitter } from "node:events";
import crypto from "node:crypto";

export class Bus extends EventEmitter {
  constructor({
    secret,
    wsBroadcast,                 // (room, event, data, { volatile }) => void
    defaultRoom = "general",
    maxSkewSec = 60,
    authMode = "mixed",          // "mixed" | "secret" | "signed"
    dedupTtlMs = 5_000,
    logger = console,
  }) {
    super();
    this.secret = secret;
    this.wsBroadcast = wsBroadcast;
    this.defaultRoom = defaultRoom;
    this.maxSkewSec = maxSkewSec;
    this.authMode = authMode;
    this.logger = logger;

    // optional dedupe across transports (helps when you retry/fallback)
    this._seen = new Map(); // id -> expiresAt
    this._dedupTtlMs = dedupTtlMs;

    setInterval(() => this._gcSeen(), 5_000).unref?.();
  }

  // ---------------------------------------------------------------------------
  // Public publish (server-side)
  // ---------------------------------------------------------------------------
  publish(room, event, data, { volatile = false, id = null, source = "bus" } = {}) {
    const r = room || this.defaultRoom;
    const e = event;

    // Broadcast to websocket clients
    this.wsBroadcast(r, e, data, { volatile });

    // Also emit locally (optional hooks)
    this.emit("broadcast", { room: r, event: e, data, volatile, id, source });
  }

  // ---------------------------------------------------------------------------
  // Ingress adapters
  // ---------------------------------------------------------------------------

  fromUdp(udpApp, { volatile = true } = {}) {
    udpApp.on("message", (msg, rinfo) => {
      const raw = msg.toString();
      let packet;
      try {
        packet = JSON.parse(raw);
      } catch {
        return; // UDP: ignore noise by design
      }

      const meta = {
        transport: "udp",
        volatile,
        remote: rinfo ? `${rinfo.address}:${rinfo.port}` : "",
        raw,
      };

      this._ingestPacket(packet, meta);
    });

    return this;
  }

  fromTcpNdjson(tcpLayer) {
    tcpLayer.on("connection", (socket) => {
      let buffer = "";

      socket.on("data", (chunk) => {
        buffer += chunk.toString();

        if (!buffer.includes("\n")) return;

        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const raw = line.trim();
          if (!raw) continue;

          let packet;
          try {
            packet = JSON.parse(raw);
          } catch {
            continue;
          }

          const meta = {
            transport: "tcp",
            volatile: false,
            remote: socket.remoteAddress || "",
            raw,
          };

          this._ingestPacket(packet, meta);
        }
      });

      socket.on("error", () => {});
    });

    return this;
  }

  fromHttpInternal(app, { path = "/internal/broadcast" } = {}) {
    // IMPORTANT: register this BEFORE your /* catch-all if your router is order-dependent.
    app.post(path, async (req, res) => {
      // 1) Auth header
      const auth = (req.headers?.["authorization"] || "") + "";
      if (!auth || auth !== `Bearer ${this.secret}`) {
        res.statusCode = 403;
        return res.end("Forbidden");
      }

      // 2) Read raw body
      let rawBody = "";
      try {
        if (typeof req.buffer === "function") {
          rawBody = (await req.buffer()).toString("utf8");
        } else {
          rawBody = await new Promise((resolve, reject) => {
            let d = "";
            req.on("data", (c) => (d += c));
            req.on("end", () => resolve(d));
            req.on("error", reject);
          });
        }
      } catch {
        res.statusCode = 400;
        return res.end("Body Error");
      }

      // 3) Signature headers (same logic you already use today)
      const ts = parseInt(req.headers?.["x-raw-timestamp"] || "0", 10);
      const sig = (req.headers?.["x-raw-signature"] || "") + "";

      if (!this._verifyHttpSignature(rawBody, ts, sig)) {
        res.statusCode = 403;
        return res.end("Signature Fail");
      }

      // 4) Parse + ingest
      let body;
      try {
        body = JSON.parse(rawBody);
      } catch {
        res.statusCode = 400;
        return res.end("JSON Error");
      }

      const meta = { transport: "http", volatile: false, remote: req.socket?.remoteAddress || "", raw: rawBody };

      const ok = this._ingestPacket(body, meta);

      res.statusCode = ok ? 200 : 400;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(ok ? { status: "ok" } : { status: "error" }));
    });

    return this;
  }

  // ---------------------------------------------------------------------------
  // Internals: normalize + auth + route
  // ---------------------------------------------------------------------------

  _ingestPacket(packet, meta) {
    // Normalize different payload shapes into: {t,r,e,d,id?}
    const norm = this._normalize(packet);
    if (!norm) return false;

    // Auth
    if (!this._authorize(norm, meta)) return false;

    // Dedup (optional)
    if (norm.id && this._isDup(norm.id)) return true;

    // Route
    if (norm.t === "broadcast") {
      this.publish(norm.r, norm.e, norm.d, { volatile: !!meta.volatile, id: norm.id, source: meta.transport });
      return true;
    }

    return false;
  }

  _normalize(p) {
    // Accept canonical: {t,r,e,d}
    if (p && typeof p === "object" && p.t && p.e) {
      return {
        t: String(p.t),
        r: p.r ? String(p.r) : this.defaultRoom,
        e: String(p.e),
        d: p.d,
        id: p.id ? String(p.id) : null,
        s: p.s ? String(p.s) : null,
        ts: p.ts ? Number(p.ts) : null,
        sig: p.sig ? String(p.sig) : null,
      };
    }

    // Accept HTTP legacy: {room,event,data}
    if (p && typeof p === "object" && p.event) {
      return {
        t: "broadcast",
        r: p.room ? String(p.room) : this.defaultRoom,
        e: String(p.event),
        d: p.data,
        id: p.id ? String(p.id) : null,
        s: p.s ? String(p.s) : null,
        ts: p.ts ? Number(p.ts) : null,
        sig: p.sig ? String(p.sig) : null,
      };
    }

    return null;
  }

  _authorize(norm, meta) {
    // In your existing TCP/UDP code you do secret-only auth:
    //   if (msg.s !== INTERNAL_SECRET) return;:contentReference[oaicite:3]{index=3}:contentReference[oaicite:4]{index=4}
    // This Bus keeps that, but can also support a stricter signed mode later.

    if (this.authMode === "secret" || this.authMode === "mixed") {
      // For TCP/UDP packets: require p.s
      // For HTTP we already verified headers before parsing.
      if (meta.transport === "tcp" || meta.transport === "udp") {
        if (!norm.s || norm.s !== this.secret) return false;
      }
    }

    if (this.authMode === "signed") {
      // Optional future: require norm.ts + norm.sig for TCP/UDP too.
      // (Not enforced in "mixed" mode to avoid breaking current clients.)
      if (meta.transport === "tcp" || meta.transport === "udp") {
        if (!this._verifySignedEnvelope(norm)) return false;
      }
    }

    return true;
  }

  _verifyHttpSignature(rawBody, ts, sig) {
    // Matches your current rule: HMAC(secret, rawBody + timestamp) within 60s:contentReference[oaicite:5]{index=5}
    if (!ts || !sig) return false;
    const now = Math.floor(Date.now() / 1000);
    if (Math.abs(now - ts) > this.maxSkewSec) return false;

    const expected = crypto.createHmac("sha256", this.secret).update(rawBody + ts).digest("hex");
    return sig === expected;
  }

  _verifySignedEnvelope(norm) {
    // Optional strict mode for TCP/UDP (not required today).
    // If you want identical auth everywhere, we can upgrade TcpClient/UdpClient to match this.
    if (!norm.ts || !norm.sig) return false;

    const now = Math.floor(Date.now() / 1000);
    if (Math.abs(now - norm.ts) > this.maxSkewSec) return false;

    // Deterministic signature: HMAC(secret, `${t}|${r}|${e}|${hash(data)}|${ts}`)
    const dataJson = this._stableStringify(norm.d);
    const dataHash = crypto.createHash("sha256").update(dataJson).digest("hex");
    const base = `${norm.t}|${norm.r}|${norm.e}|${dataHash}|${norm.ts}`;
    const expected = crypto.createHmac("sha256", this.secret).update(base).digest("hex");

    return norm.sig === expected;
  }

  _stableStringify(v) {
    if (v === null) return "null";
    const t = typeof v;
    if (t === "number" || t === "boolean") return JSON.stringify(v);
    if (t === "string") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map((x) => this._stableStringify(x)).join(",") + "]";
    if (t === "object") {
      const keys = Object.keys(v).sort();
      return (
        "{" +
        keys
          .map((k) => JSON.stringify(k) + ":" + this._stableStringify(v[k]))
          .join(",") +
        "}"
      );
    }
    return JSON.stringify(String(v));
  }

  _isDup(id) {
    const now = Date.now();
    const exp = this._seen.get(id);
    if (exp && exp > now) return true;
    this._seen.set(id, now + this._dedupTtlMs);
    return false;
  }

  _gcSeen() {
    const now = Date.now();
    for (const [id, exp] of this._seen.entries()) {
      if (exp <= now) this._seen.delete(id);
    }
  }
}
