// securityAndAudit.js
// Enterprise-grade async audit logger for rawnode-mail.
// Zero dependencies; Node.js core only; no synchronous filesystem calls.

"use strict";

const crypto = require("crypto");
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const DEFAULT_SECRET = "rawnode-mail-audit-development-key-change-me";

function keyFromSecret(secret) {
  return crypto.createHash("sha256").update(String(secret || DEFAULT_SECRET)).digest();
}

function encrypt(text) {
  const key = keyFromSecret(process.env.AUDIT_ENCRYPTION_KEY || DEFAULT_SECRET);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(text), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `GCM1:${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

function decrypt(line) {
  const text = String(line || "");
  if (!text.startsWith("GCM1:")) {
    throw new Error("Unsupported audit log envelope");
  }

  const [, ivB64, tagB64, dataB64] = text.split(":");
  const key = keyFromSecret(process.env.AUDIT_ENCRYPTION_KEY || DEFAULT_SECRET);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivB64 || "", "base64"));
  decipher.setAuthTag(Buffer.from(tagB64 || "", "base64"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataB64 || "", "base64")),
    decipher.final(),
  ]);
  return plain.toString("utf8");
}

class AuditLogger {
  constructor(auditFilePath) {
    this.auditFilePath = auditFilePath || path.join(__dirname, "audit.log");
    this._write = Promise.resolve();
    this._ready = this._ensureFile();
  }

  async _ensureFile() {
    await fsp.mkdir(path.dirname(this.auditFilePath), { recursive: true });
    const fh = await fsp.open(this.auditFilePath, "a", 0o600);
    await fh.close();
  }

  log(event) {
    const entry = {
      timestamp: new Date().toISOString(),
      event,
    };

    const line = encrypt(JSON.stringify(entry)) + "\n";
    this._write = this._write
      .then(async () => {
        await this._ready;
        await fsp.appendFile(this.auditFilePath, line, { mode: 0o600 });
      })
      .catch((err) => {
        console.error("Error writing audit log:", err);
      });

    return this._write;
  }

  async readLogs() {
    try {
      await this._ready;
      const data = await fsp.readFile(this.auditFilePath, "utf8");
      const lines = data.split("\n").filter((line) => line.trim() !== "");
      const out = [];

      for (const line of lines) {
        try {
          out.push(JSON.parse(decrypt(line)));
        } catch {
          out.push({ error: "Failed to decrypt log entry" });
        }
      }

      return out;
    } catch (err) {
      console.error("Error reading audit logs:", err);
      return [];
    }
  }

  async close() {
    await this._write;
  }
}

const auditLogger = new AuditLogger();
module.exports = auditLogger;
module.exports.AuditLogger = AuditLogger;
module.exports.encrypt = encrypt;
module.exports.decrypt = decrypt;
