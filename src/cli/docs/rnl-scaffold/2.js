#!/usr/bin/env node
"use strict";

const fs   = require("fs");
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
  return (
    name
      .replace(/(?:^|[-_\/]([a-z]))/g, (_, c) => c.toUpperCase())
      .replace(/[-_\/]/g, "") +
    "Controller"
  );
}

function toComponentName(name) {
  return name
    .replace(/(?:^|[-_\/])([a-z])/g, (_, c) => c.toUpperCase())
    .replace(/[-_\/]/g, "");
}

// --- Templates -----------------------------------------------

function wsControllerTemplate(name) {
  return `"use strict";

const WebsocketController = require('@core/websocket/WebsocketController');

class ${name} extends WebsocketController {
  constructor(io) {
    super(io.of('/${name.replace('Controller','').toLowerCase()}'));
    // initialize state
  }

  async onExample(req, socket) {
    // handle message
  }
}

module.exports = ${name};`;
}

function httpControllerTemplate(name) {
  return `"use strict";

class ${name} {
  async index({ request, response, view }) {
    return view.render('...');
  }
}

module.exports = ${name};`;
}

function serverLiveTemplate(name) {
  return `"use strict";

const { ClientLiveComponent } = require('@public/assets/js/rawnodelive.js');

class ${name} extends ClientLiveComponent {
  // server-side logic if used for SSR
}

module.exports = ${name};`;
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

${name}Component.controller   = '@controllers/websocket/${name}Controller';
${name}Component.wsNamespace = '/${name.toLowerCase()}';

registerLiveComponent('${name}Component', ${name}Component);`;
}

function viewTemplate(name) {
  return `<div data-live-component=\"${name}Component\" data-params='{}'></div>`;
}

// --- CLI Logic -----------------------------------------------

const args = process.argv.slice(2);
if (args.length < 3 || args[0] !== "generate") {
  console.log(`
Usage: rnl-scaffold.js generate <type> <Name>

types:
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
  rnl-scaffold.js generate service User
  rnl-scaffold.js generate model Order
  rnl-scaffold.js generate route-http products
  rnl-scaffold.js generate view dashboard
  `);
  process.exit(1);
}

const [, type, rawName] = args;
const Name = rawName.trim();
if (!Name) die("You must supply a Name");

switch (type) {
  case "websocket-controller": {
    const className = toPascal(Name);
    const dir       = path.join(process.cwd(), "app/controllers/websocket"); ensureDir(dir);
    const file      = path.join(dir, `${className}.js`);
    fs.writeFileSync(file, wsControllerTemplate(className));
    console.log(`Created WebSocket controller: ${file}`);
    break;
  }
  case "http-controller": {
    let className = toPascal(Name);
    if (!/Controller$/.test(className)) className += "Controller";
    const dir  = path.join(process.cwd(), "app/controllers/http"); ensureDir(dir);
    const file = path.join(dir, `${className}.js`);
    fs.writeFileSync(file, httpControllerTemplate(className));
    console.log(`Created HTTP controller: ${file}`);
    break;
  }
  case "live-server": {
    const className = toPascal(Name);
    const dir       = path.join(process.cwd(), "app/live"); ensureDir(dir);
    const file      = path.join(dir, `${className}.js`);
    fs.writeFileSync(file, serverLiveTemplate(className));
    console.log(`Created server Live component: ${file}`);
    break;
  }
  case "live-client": {
    const compName = toComponentName(Name);
    const jsDir    = path.join(process.cwd(), "public/assets/js"); ensureDir(jsDir);
    const jsFile   = path.join(jsDir, `${compName}Component.js`);
    fs.writeFileSync(jsFile, clientComponentTemplate(compName));
    console.log(`Created client component script: ${jsFile}`);
    const viewDir  = path.join(process.cwd(), "views/live"); ensureDir(viewDir);
    const viewFile = path.join(viewDir, `${Name.toLowerCase()}.rnv`);
    fs.writeFileSync(viewFile, viewTemplate(compName));
    console.log(`Created view placeholder: ${viewFile}`);
    break;
  }
  case "service": {
    const className = `${Name.charAt(0).toUpperCase() + Name.slice(1)}Service`;
    const dir       = path.join(process.cwd(), "app/services"); ensureDir(dir);
    const file      = path.join(dir, `${className}.js`);
    const content   = `"use strict";

class ${className} {
  constructor() {}
}

module.exports = ${className};`;
    fs.writeFileSync(file, content);
    console.log(`Created service: ${file}`);
    break;
  }
  case "model": {
    const className = Name.charAt(0).toUpperCase() + Name.slice(1);
    const dir       = path.join(process.cwd(), "app/models"); ensureDir(dir);
    const file      = path.join(dir, `${className}.js`);
    const content   = `"use strict";

class ${className} {
  constructor() {}
}

module.exports = ${className};`;
    fs.writeFileSync(file, content);
    console.log(`Created model: ${file}`);
    break;
  }
  case "repository": {
    const className = `${Name.charAt(0).toUpperCase() + Name.slice(1)}Repository`;
    const dir       = path.join(process.cwd(), "app/repositories"); ensureDir(dir);
    const file      = path.join(dir, `${className}.js`);
    const content   = `"use strict";

class ${className} {
  // implement data access
}

module.exports = ${className};`;
    fs.writeFileSync(file, content);
    console.log(`Created repository: ${file}`);
    break;
  }
  case "provider": {
    const className = `${Name.charAt(0).toUpperCase() + Name.slice(1)}Provider`;
    const dir       = path.join(process.cwd(), "app/providers"); ensureDir(dir);
    const file      = path.join(dir, `${className}.js`);
    const content   = `"use strict";

class ${className} {
  register() {}
  boot() {}
}

module.exports = ${className};`;
    fs.writeFileSync(file, content);
    console.log(`Created provider: ${file}`);
    break;
  }
  case "module": {
    const moduleDir = path.join(process.cwd(), "modules", Name.toLowerCase()); ensureDir(moduleDir);
    const file      = path.join(moduleDir, "index.js");
    const content   = `"use strict";

module.exports = function register${Name.charAt(0).toUpperCase() + Name.slice(1)}(app) {
  // module setup
};`;
    fs.writeFileSync(file, content);
    console.log(`Created module: ${file}`);
    break;
  }
  case "plugin": {
    const pluginDir = path.join(process.cwd(), "plugins", Name.toLowerCase()); ensureDir(pluginDir);
    const file      = path.join(pluginDir, "index.js");
    const content   = `"use strict";

module.exports = function ${Name.charAt(0).toUpperCase() + Name.slice(1)}Plugin(app) {
  // plugin logic
};`;
    fs.writeFileSync(file, content);
    console.log(`Created plugin: ${file}`);
    break;
  }
  case "schema": {
    const fileName = `${Name.charAt(0).toUpperCase() + Name.slice(1)}Schema.js`;
    const dir      = path.join(process.cwd(), "app/schemas"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    const content  = `"use strict";

module.exports = {
  // JSON schema for ${Name}
};`;
    fs.writeFileSync(file, content);
    console.log(`Created schema: ${file}`);
    break;
  }
  case "validator": {
    const fileName = `${Name.charAt(0).toUpperCase() + Name.slice(1)}Validator.js`;
    const dir      = path.join(process.cwd(), "app/validators"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    const content  = `"use strict";

class ${Name.charAt(0).toUpperCase() + Name.slice(1)}Validator {
  validate(data) { return true; }
}

module.exports = ${Name.charAt(0).toUpperCase() + Name.slice(1)}Validator;`;
    fs.writeFileSync(file, content);
    console.log(`Created validator: ${file}`);
    break;
  }
  case "middleware": {
    const fileName = `${Name.charAt(0).toUpperCase() + Name.slice(1)}Middleware.js`;
    const dir      = path.join(process.cwd(), "middlewares"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    const content  = `"use strict";

module.exports = async function ${Name.charAt(0).toUpperCase() + Name.slice(1)}Middleware(ctx, next) {
  await next();
};`;
    fs.writeFileSync(file, content);
    console.log(`Created middleware: ${file}`);
    break;
  }
  case "event": {
    const fileName = `${Name.charAt(0).toUpperCase() + Name.slice(1)}Event.js`;
    const dir      = path.join(process.cwd(), "app/events"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    const content  = `"use strict";

module.exports = class ${Name.charAt(0).toUpperCase() + Name.slice(1)}Event {
  constructor(payload) { this.payload = payload; }
};`;
    fs.writeFileSync(file, content);
    console.log(`Created event: ${file}`);
    break;
  }
  case "listener": {
    const fileName = `${Name.charAt(0).toUpperCase() + Name.slice(1)}Listener.js`;
    const dir      = path.join(process.cwd(), "app/listeners"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    const content  = `"use strict";

module.exports = class ${Name.charAt(0).toUpperCase() + Name.slice(1)}Listener {
  async handle(event) {}
};`;
    fs.writeFileSync(file, content);
    console.log(`Created listener: ${file}`);
    break;
  }
  case "route-http": {
    const fileName = `${Name.toLowerCase()}.js`;
    const dir      = path.join(process.cwd(), "routes/http"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    const content  = `"use strict";

module.exports = router => {
  router.get('/${Name.toLowerCase()}', '<Controller>.<handler>');
};`;
    fs.writeFileSync(file, content);
    console.log(`Created HTTP route: ${file}`);
    break;
  }
  case "route-ws": {
    const fileName = `${Name.toLowerCase()}.js`;
    const dir      = path.join(process.cwd(), "routes/websockets"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    const content  = `"use strict";

module.exports = router => {
  router.of('/${Name.toLowerCase()}')
    .connection('<Controller>')
    .on('<path>', '<handler>');
};`;
    fs.writeFileSync(file, content);
    console.log(`Created WebSocket route: ${file}`);
    break;
  }
  case "route-tcp": {
    const fileName = `${Name.toLowerCase()}.js`;
    const dir      = path.join(process.cwd(), "routes/tcp"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    const content  = `"use strict";

module.exports = (server) => {
  // server.on('data', ...)
};`;
    fs.writeFileSync(file, content);
    console.log(`Created TCP route: ${file}`);
    break;
  }
  case "route-tls": {
    const fileName = `${Name.toLowerCase()}.js`;
    const dir      = path.join(process.cwd(), "routes/tls"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    const content  = `"use strict";

module.exports = (server) => {
  // TLS server logic
};`;
    fs.writeFileSync(file, content);
    console.log(`Created TLS route: ${file}`);
    break;
  }
  case "route-udp": {
    const fileName = `${Name.toLowerCase()}.js`;
    const dir      = path.join(process.cwd(), "routes/udp"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    const content  = `"use strict";

module.exports = (socket) => {
  // UDP socket logic
};`;
    fs.writeFileSync(file, content);
    console.log(`Created UDP route: ${file}`);
    break;
  }
  case "route-api": {
    const fileName = `${Name.toLowerCase()}.js`;
    const dir      = path.join(process.cwd(), "routes/api"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    const content  = `"use strict";

module.exports = router => {
  router.get('/${Name.toLowerCase()}', '<Controller>.<handler>');
};`;
    fs.writeFileSync(file, content);
    console.log(`Created API route: ${file}`);
    break;
  }
  case "view": {
    const viewDir  = path.join(process.cwd(), "views"); ensureDir(viewDir);
    const file     = path.join(viewDir, `${Name.toLowerCase()}.rnv`);
    fs.writeFileSync(file, viewTemplate(Name));
    console.log(`Created view: ${file}`);
    break;
  }
  case "option": {
    const fileName = `${Name}.js`;
    const dir      = path.join(process.cwd(), "app/options"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    fs.writeFileSync(file, `module.exports = { /* options for ${Name} */ };`);
    console.log(`Created option: ${file}`);
    break;
  }
  case "config": {
    const fileName = `${Name.toLowerCase()}.js`;
    const dir      = path.join(process.cwd(), "config"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    fs.writeFileSync(file, `module.exports = { /* config for ${Name} */ };`);
    console.log(`Created config: ${file}`);
    break;
  }
  case "facade": {
    const fileName = `${Name.charAt(0).toUpperCase() + Name.slice(1)}Facade.js`;
    const dir      = path.join(process.cwd(), "app/facades"); ensureDir(dir);
    const file     = path.join(dir, fileName);
    fs.writeFileSync(file, `module.exports = class ${Name.charAt(0).toUpperCase() + Name.slice(1)}Facade {};`);
    console.log(`Created facade: ${file}`);
    break;
  }
  case "storage": {
    const dir = path.join(process.cwd(), "storage", Name.toLowerCase()); ensureDir(dir);
    console.log(`Created storage directory: ${dir}`);
    break;
  }
  default:
    die(`Unknown type: ${type}`);
}
