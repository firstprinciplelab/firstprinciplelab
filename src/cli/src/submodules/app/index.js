#!/usr/bin/env node
"use strict";



// --- Templates -----------------------------------------------

// --- CLI Logic -----------------------------------------------

const args = process.argv.slice(2);

if (args.length < 3 || args[0] !== "generate") {
    console.log(`
Usage: rawnode generate <type> <Name>

Types:
  websocket-controller
  http-controller
  live-server
  live-client
  service
  model
  repository
  provider
  module
  plugin
  schema
  validator
  middleware
  event
  listener
  route-http
  route-ws
  route-tcp
  route-tls
  route-udp
  route-api
  view
  option
  config
  facade
  storage

Examples:
  rawnode generate service User
  rawnode generate model Order
  rawnode generate route-http products
  rawnode generate view dashboard
`);
    process.exit(1);
}

const [, type, rawName] = args;
const Name = rawName.trim();
if (!Name) die("You must supply a Name");

switch (type) {
    case "plugin":
        break;
    default:
        die(`Unknown type: ${type}`);
}
