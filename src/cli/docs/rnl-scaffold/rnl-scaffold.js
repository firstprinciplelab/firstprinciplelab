#!/usr/bin/env node
"use strict";

const fs      = require("fs");
const path    = require("path");
const { program } = require("commander");

// Utility functions
function toPascal(name) {
  return (
    name
      .replace(/(?:^|[-_\/])([a-z])/g, (_, c) => c.toUpperCase())
      .replace(/[-_\/]/g, "") +
    "Controller"
  );
}

function toComponentName(name) {
  return name
    .replace(/(?:^|[-_\/])([a-z])/g, (_, c) => c.toUpperCase())
    .replace(/[-_\/]/g, "");
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

// Templates
function wsControllerTemplate(name) {
  return `"use strict";

const WebsocketController = require("@core/websocket/WebsocketController");

class ${name} extends WebsocketController {
  constructor(io) {
    super(io.of("/${name
      .replace("Controller", "")
      .toLowerCase()}"));
    // initialize state
  }

  // Example handler:
  async onExample(req, socket) {
    // handle message
  }
}

module.exports = ${name};
`;
}

function httpControllerTemplate(name) {
  return `"use strict";

class ${name} {
  // GET /path
  async index({ request, response, view }) {
    return view.render("...");
  }
}

module.exports = ${name};
`;
}

function serverLiveTemplate(name) {
  return `"use strict";

const { ClientLiveComponent } = require("@public/assets/js/rawnodelive.js");

class ${name} extends ClientLiveComponent {
  // server-side logic if used for SSR
}

module.exports = ${name};
`;
}

function clientComponentTemplate(name) {
  return `"use strict";

class ${name}Component extends ClientLiveComponent {
  async beforeMount() {
    // init state
  }

  async render() {
    this.root.innerHTML = \`<div>Hello from ${name}!</div>\`;
  }
}

${name}Component.controller   = "@controllers/websocket/${name}Controller";
${name}Component.wsNamespace = "/${name.toLowerCase()}";

// register
registerLiveComponent("${name}Component", ${name}Component);
`;
}

function viewTemplate(name) {
  return `<div data-live-component="${name}Component" data-params="{}"></div>`;
}

// CLI commands
program
  .command("generate websocket-controller <name>")
  .description("Create a new WebSocket controller")
  .action((name) => {
    const className = toPascal(name);
    const dir       = path.join(process.cwd(), "app/controllers/websocket");
    ensureDir(dir);
    const file = path.join(dir, `${className}.js`);
    fs.writeFileSync(file, wsControllerTemplate(className));
    console.log(`Created WebSocket controller: ${file}`);
  });

program
  .command("generate http-controller <name>")
  .description("Create a new HTTP controller")
  .action((name) => {
    const className = toPascal(name);
    const dir       = path.join(process.cwd(), "app/controllers/http");
    ensureDir(dir);
    const file = path.join(dir, `${className}.js`);
    fs.writeFileSync(file, httpControllerTemplate(className));
    console.log(`Created HTTP controller: ${file}`);
  });

program
  .command("generate live-server <name>")
  .description("Create a new server-side Live component helper")
  .action((name) => {
    const className = toPascal(name);
    const dir       = path.join(process.cwd(), "app/live");
    ensureDir(dir);
    const file = path.join(dir, `${className}.js`);
    fs.writeFileSync(file, serverLiveTemplate(className));
    console.log(`Created server Live component: ${file}`);
  });

program
  .command("generate live-client <name>")
  .description("Create a new client-side Live component and view")
  .action((name) => {
    const compName = toComponentName(name);

    // JS
    const jsDir  = path.join(process.cwd(), "public/assets/js");
    ensureDir(jsDir);
    const jsFile = path.join(jsDir, `${compName}Component.js`);
    fs.writeFileSync(jsFile, clientComponentTemplate(compName));
    console.log(`Created client component script: ${jsFile}`);

    // View
    const viewDir  = path.join(process.cwd(), "views/live");
    ensureDir(viewDir);
    const viewFile = path.join(viewDir, `${name.toLowerCase()}.rnv`);
    fs.writeFileSync(viewFile, viewTemplate(compName));
    console.log(`Created view placeholder: ${viewFile}`);
  });

program.parse(process.argv);
