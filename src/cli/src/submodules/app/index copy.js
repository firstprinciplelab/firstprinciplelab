#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

// --- Helpers -------------------------------------------------

function die(msg) {
    console.error("Error:", msg);
    process.exit(1);
}

function ensureDir(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function toPascal(name) {
    return name.replace(/(?:^|[-_\/])([a-z])/g, (_, c) => c.toUpperCase()).replace(/[-_\/]/g, "") + "Controller";
}

function toComponentName(name) {
    return name.replace(/(?:^|[-_\/])([a-z])/g, (_, c) => c.toUpperCase()).replace(/[-_\/]/g, "");
}

// --- Templates -----------------------------------------------

function wsControllerTemplate(name) {
    return `"use strict";

const WebsocketController = require("@core/websocket/WebsocketController");

class ${name} extends WebsocketController {
  constructor(io) {
    super(io.of("/${name.replace("Controller", "").toLowerCase()}"));
    // initialize state
  }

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
    case "websocket-controller": {
        const className = toPascal(Name);
        const dir = path.join(process.cwd(), "app/controllers/websocket");
        ensureDir(dir);
        const file = path.join(dir, `${className}.js`);
        fs.writeFileSync(file, wsControllerTemplate(className));
        console.log(`Created WebSocket controller: ${file}`);
        break;
    }

    case "http-controller": {
        let className = toPascal(Name);
        if (!className.endsWith("Controller")) className += "Controller";
        const dir = path.join(process.cwd(), "app/controllers/http");
        ensureDir(dir);
        const file = path.join(dir, `${className}.js`);
        fs.writeFileSync(file, httpControllerTemplate(className));
        console.log(`Created HTTP controller: ${file}`);
        break;
    }

    case "live-server": {
        const className = toPascal(Name);
        const dir = path.join(process.cwd(), "app/live");
        ensureDir(dir);
        const file = path.join(dir, `${className}.js`);
        fs.writeFileSync(file, serverLiveTemplate(className));
        console.log(`Created server Live component: ${file}`);
        break;
    }

    case "live-client": {
        const compName = toComponentName(Name);
        // JS
        const jsDir = path.join(process.cwd(), "public/assets/js");
        ensureDir(jsDir);
        const jsFile = path.join(jsDir, `${compName}Component.js`);
        fs.writeFileSync(jsFile, clientComponentTemplate(compName));
        console.log(`Created client component script: ${jsFile}`);
        // View
        const viewDir = path.join(process.cwd(), "views/live");
        ensureDir(viewDir);
        const viewFile = path.join(viewDir, `${Name.toLowerCase()}.rnv`);
        fs.writeFileSync(viewFile, viewTemplate(compName));
        console.log(`Created view placeholder: ${viewFile}`);
        break;
    }

    case "service": {
        const className = `${Name[0].toUpperCase() + Name.slice(1)}Service`;
        const dir = path.join(process.cwd(), "app/services");
        ensureDir(dir);
        const file = path.join(dir, `${className}.js`);
        const content = `"use strict";

class ${className} {
  constructor() {}
}

module.exports = ${className};
`;
        fs.writeFileSync(file, content);
        console.log(`Created service: ${file}`);
        break;
    }

    case "plugin": {
        // Convert raw Name (may contain hyphens/underscores) into PascalCase
        const pluginBase = Name.split(/[-_/]+/) // split on '-', '_', or '/'
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join("");
        const className = `${pluginBase}Plugin`;

        // Ensure plugins/<name> directory exists
        const pluginDir = path.join(process.cwd(), "plugins", Name.toLowerCase());
        ensureDir(pluginDir);

        // Write out index.js
        const file = path.join(pluginDir, "index.js");
        const content = `"use strict";

module.exports = function ${className}(app) {
  // plugin logic
};`;

        fs.writeFileSync(file, content);
        console.log(`Created plugin: ${file}`);
        break;
    }

    //    case "plugin": {
    //       const pluginDir = path.join(process.cwd(), "plugins", Name.toLowerCase()); ensureDir(pluginDir);
    //       const file      = path.join(pluginDir, "index.js");
    //       const content   = `"use strict";

    //   module.exports = function ${Name.charAt(0).toUpperCase() + Name.slice(1)}Plugin(app) {
    //     // plugin logic
    //   };`;
    //       fs.writeFileSync(file, content);
    //       console.log(`Created plugin: ${file}`);
    //       break;
    //     }

    // ... (other cases follow the same clean pattern) ...

    default:
        die(`Unknown type: ${type}`);
}
