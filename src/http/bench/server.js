import rawnodeHttp from "../src/index.js";

const port = Number(process.env.PORT || 3000);
const host = String(process.env.HOST || "127.0.0.1");
const scenario = String(process.env.SCENARIO || "hello");
const routes = Number(process.env.ROUTES || 10_000);
const mwDepth = Number(process.env.MW || 50);
const profile = String(process.env.PROFILE || 'ultra');

const app = rawnodeHttp({ profile });

function ok(req, res) {
  res.type("text/plain").send("ok");
}

switch (scenario) {
  case "hello": {
    app.get("/", ok);
    break;
  }

  case "params": {
    app.get("/users/:id", (req, res) => res.type("text/plain").send(String(req.params.id)));
    break;
  }

  case "use_params": {
    app.use("/api/:v", (req, res, next) => {
      void req.params?.v;
      next();
    });
    app.get("/api/:v/users/:id", ok);
    break;
  }

  case "use_wildcard": {
    app.use("/assets/*", (req, res, next) => {
      void req.params?.[0];
      next();
    });
    app.get("/assets/*", ok);
    break;
  }

  case "format": {
    app.get("/fmt", (req, res) => {
      res.format({
        html() {
          this.send("<p>ok</p>");
        },
        json() {
          this.json({ ok: true });
        },
        text() {
          this.type("text/plain").send("ok");
        },
        default() {
          this.type("text/plain").send("ok");
        }
      });
    });
    break;
  }

  case "middleware": {
    const noop = (req, res, next) => next();
    for (let i = 0; i < mwDepth; i++) app.use(noop);
    app.get("/", ok);
    break;
  }

  case "json": {
    app.get('/json', (_req, res) => res.json({ ok: true, runtime: 'rawnode' }));
    break;
  }

  case "async": {
    app.get('/async', async (_req, res) => { await Promise.resolve(); res.type('text/plain').send('ok'); });
    break;
  }

  case "many_routes": {
    for (let i = 0; i < routes; i++) app.get(`/r${i}`, ok);
    app.get("/target", ok);
    break;
  }

  default:
    throw new Error(
      `Unknown SCENARIO="${scenario}". Use: hello, params, use_params, use_wildcard, format, middleware, json, async, many_routes`
    );
}

const server = app.listen(port, host, () => {
  console.log(`rawnode-http bench :${port} scenario=${scenario} profile=${profile} routes=${routes} mw=${mwDepth}`);
});

async function shutdown() {
  try { await server.gracefulClose({ timeoutMs: 2_000 }); process.exit(0); }
  catch { process.exit(1); }
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
