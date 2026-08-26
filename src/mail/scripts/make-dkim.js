#!/usr/bin/env node
"use strict";

const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { promisify } = require("node:util");

const generateKeyPair = promisify(crypto.generateKeyPair);

async function main() {
  const domain = process.env.DOMAIN || process.env.MAIL_DKIM_DOMAIN || "example.com";
  const selector = process.env.SELECTOR || process.env.MAIL_DKIM_SELECTOR || "rn1";
  const algo = String(process.env.ALGORITHM || "rsa").toLowerCase();
  const dir = path.resolve(process.env.OUT_DIR || "dkim");

  await fsp.mkdir(dir, { recursive: true });

  const keyPair = algo === "ed25519"
    ? await generateKeyPair("ed25519")
    : await generateKeyPair("rsa", { modulusLength: 2048, publicExponent: 0x10001 });

  const privPem = keyPair.privateKey.export({
    type: algo === "ed25519" ? "pkcs8" : "pkcs1",
    format: "pem",
  });
  const publicKey = crypto.createPublicKey(keyPair.privateKey);
  const pubPem = publicKey.export({ type: "spki", format: "pem" });
  const pubDer = publicKey.export({ type: "spki", format: "der" });
  const pubB64 = Buffer.from(pubDer).toString("base64");

  await fsp.writeFile(path.join(dir, "private.pem"), privPem, { mode: 0o600 });
  await fsp.writeFile(path.join(dir, "public.pem"), pubPem, { mode: 0o644 });

  const k = algo === "ed25519" ? "ed25519" : "rsa";
  console.log("\nSaved:");
  console.log(`  ${path.join(dir, "private.pem")}  (600)`);
  console.log(`  ${path.join(dir, "public.pem")}\n`);
  console.log("DNS TXT record:\n");
  console.log(`${selector}._domainkey.${domain} IN TXT "v=DKIM1; k=${k}; p=${pubB64}"\n`);
  console.log("Environment:");
  console.log(`  MAIL_DKIM_DOMAIN=${domain}`);
  console.log(`  MAIL_DKIM_SELECTOR=${selector}`);
  console.log(`  MAIL_DKIM_KEY_PATH=${path.join(dir, "private.pem")}\n`);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exitCode = 1;
});
