"use strict";

const crypto = require("crypto");
const path = require("path");
const fs = require("fs");

class Queue {
  constructor(cfg, logger) {
    this.cfg = Object.assign({ database: "rawmongo", coll: "queues" }, cfg || {});
    this.logger = logger || { info() {}, error() {} };
    this._mongo = null;
  }
  async init() {
    // Expect your RawMongo client entrypoint. Keep explicit.
    const RawMongoClient = require("../../../rawmongo/client"); // your driver
    this._mongo = new RawMongoClient({ db: this.cfg.database });
    if (this._mongo.isConnected === false) { await this._mongo.connect(); }
    // minimal index
    await this._mongo.createIndex(this.cfg.coll, { state: 1, nextAt: 1 });
  }
  async close() {
    if (this._mongo && this._mongo.isConnected === true) { await this._mongo.disconnect(); }
  }
  async enqueueInbound(meta) {
    const qid = crypto.randomBytes(12).toString("hex");
    const doc = {
      qid,
      state: "queued",
      attempts: 0,
      nextAt: Date.now(),
      route: "local-or-outbound",
      dest: this._destKey(meta.to || []),
      meta,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await this._mongo.insertOne(this.cfg.coll, doc);
    return { qid };
  }
  _destKey(rcpts) {
    const domains = new Set();
    for (let i = 0; i < rcpts.length; i++) {
      const at = String(rcpts[i]).split("@");
      if (at.length === 2) { domains.add(at[1].toLowerCase()); }
    }
    return Array.from(domains).sort().join(",");
  }
}

module.exports = { Queue };


