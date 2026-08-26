"use strict";

const { SMTPServer } = require("../../server/smtp/server");

module.exports = async function run(argv, env) {
  const cfg = require("../../../config/rawmail.example.js"); // replace with loader
  const srv = await SMTPServer.create(cfg);
  process.on("SIGINT", async () => { await srv.close(); process.exit(0); });
};


