"use strict";

module.exports = {
  name: "mx.rawnode.local",
  listen: [
    { host: "0.0.0.0", port: 25,  tls: false },
    { host: "0.0.0.0", port: 587, tls: false },
    { host: "0.0.0.0", port: 465, tls: true }
  ],
  starttls: true,
  requireTLS: false,
  maxSize: 25 * 1024 * 1024,
  tlsOptions: { minVersion: "TLSv1.2" },
  spool: { dir: "./var/spool" },
  queue: { database: "rawmongo" }
};


