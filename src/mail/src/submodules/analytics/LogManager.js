// analytics.js
// Async, append-only email log persistence using only Node.js core modules.

"use strict";

const fs = require("fs");
const fsp = fs.promises;
const path = require("path");

class LogManager {
  constructor(filePath) {
    this.filePath = filePath || path.join(__dirname, "emaillogs.jsonl");
    this._write = Promise.resolve();
    this._ready = this._ensureFile();
  }

  async _ensureFile() {
    await fsp.mkdir(path.dirname(this.filePath), { recursive: true });
    const fh = await fsp.open(this.filePath, "a", 0o600);
    await fh.close();
  }

  logEmailEvent(event) {
    const record = Object.assign({ timestamp: new Date().toISOString() }, event || {});
    const line = JSON.stringify(record) + "\n";

    this._write = this._write
      .then(async () => {
        await this._ready;
        await fsp.appendFile(this.filePath, line, { mode: 0o600 });
      })
      .catch((err) => console.error("Error writing logs:", err));

    return this._write;
  }

  async getLogs() {
    try {
      await this._ready;
      const data = await fsp.readFile(this.filePath, "utf8");
      const logs = [];
      for (const line of data.split("\n")) {
        if (!line.trim()) continue;
        try {
          logs.push(JSON.parse(line));
        } catch {
          logs.push({ error: "Invalid log entry" });
        }
      }
      return logs;
    } catch {
      return [];
    }
  }

  async close() {
    await this._write;
  }
}

const logManager = new LogManager();
module.exports = logManager;
module.exports.LogManager = LogManager;
