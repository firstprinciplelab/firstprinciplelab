#!/usr/bin/env node

// Main cli entry point (public API)

"use strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import http from "node:http";
import crypto from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Dotenv, classifyKey, maskConfig, validateEnterprisePolicy } from "../src/index.js";

function parseArgs(rawArgs, cmdDef = {}) {
    const opts = {};
    const params = [];
    for (let i = 0; i < rawArgs.length; i++) {
        const a = rawArgs[i];
        if (a.startsWith("--")) {
            const eq = a.indexOf("=");
            if (eq !== -1) {
                opts[a.slice(2, eq)] = a.slice(eq + 1);
                continue;
            }
            const name = a.slice(2);
            const next = rawArgs[i + 1];
            if (next != null && !next.startsWith("--")) {
                opts[name] = next;
                i++;
            } else {
                opts[name] = true;
            }
        } else {
            params.push(a);
        }
    }
    const need = cmdDef.args ? cmdDef.args.length : 0;
    while (params.length < need) params.push(undefined);
    return { params, opts };
}

function resolveEnvPath(maybe) {
    return maybe ? path.resolve(process.cwd(), maybe) : path.resolve(process.cwd(), ".env");
}

function reveal(opts = {}) {
    return opts.reveal === true || opts.raw === true || opts.unsafe === true;
}

function writeJson(value) {
    process.stdout.write(JSON.stringify(value, null, 2) + "\n");
}

function printConfig(map, opts = {}) {
    writeJson(reveal(opts) ? map : maskConfig(map));
}

async function loadSchema(schemaPath) {
    if (!schemaPath) return null;
    const raw = await fsp.readFile(path.resolve(process.cwd(), schemaPath), "utf8");
    return JSON.parse(raw);
}

function ensureKeyCanReveal(key, opts = {}) {
    if (reveal(opts)) return;
    if (classifyKey(key) === "secret") {
        throw new Error(`Key '${key}' is classified as secret. Re-run with --reveal to print it.`);
    }
}

async function lint(file, opts) {
    const schema = await loadSchema(opts.schema);
    if (!schema) throw new Error("--schema <schema-file> required");
    const loader = new Dotenv({ policy: { warnUnknown: opts["warn-unknown"] === true } });
    const { parsed, errors, diagnostics } = await loader.configStream({ path: resolveEnvPath(file), override: false, schema, enforcePolicy: opts.enforce !== "false" });
    if (errors?.length) throw new Error(`Lint failed: ${errors.map((e) => e.message || e).join(", ")}`);
    if (diagnostics?.length) writeJson({ ok: true, diagnostics });
    else console.log("Lint passed.");
}

async function dump(file, opts) {
    const p = resolveEnvPath(file);
    const schema = await loadSchema(opts.schema).catch(() => null);
    const loader = new Dotenv();
    const { parsed, error, errors } = await loader.cascadeConfigStream({ path: p, baseFile: p, override: true, schema, enforcePolicy: opts.enforce !== "false" });
    if (error) throw error;
    if (errors?.length) throw new Error(errors.map((e) => e.message || e).join(", "));
    printConfig(parsed || {}, opts);
}

async function validate(example, opts) {
    const loader = new Dotenv();
    const { error } = await loader.safeConfigAsync({ example });
    if (error) throw new Error(error.message);
    console.log("Example valid.");
}

async function getKey(key, opts) {
    if (!key) throw new Error("get <key> required");
    ensureKeyCanReveal(key, opts);
    const loader = new Dotenv();
    await loader.configStream({ override: false, path: resolveEnvPath(opts.file) });
    const val = loader.currentConfig[key] ?? process.env[key];
    if (val === undefined) throw new Error(`Key '${key}' not found.`);
    console.log(val);
}

async function setKey(key, value, opts = {}) {
    if (key === undefined || value === undefined) throw new Error("Usage: set <key> <value> [--file <path>]");
    const filePath = resolveEnvPath(opts.file);
    const loader = new Dotenv({ logger: console, debug: opts.debug });

    try {
        await loader.configStream({ path: filePath, override: false, enforcePolicy: false });
    } catch (loadError) {
        if (loadError.code !== "ENOENT" && opts.debug) console.warn(`Creating ${filePath}; previous load failed: ${loadError.message}`);
        loader.currentConfig = {};
    }

    loader.set(key, value);
    const { error: saveError } = await loader.saveStream({ path: filePath, mode: 0o600 });
    if (saveError) throw new Error(`Failed to save .env file to '${filePath}': ${saveError.message}`);

    const shown = classifyKey(key) === "secret" && !reveal(opts) ? "[redacted]" : value;
    console.log(`Set ${key}=${shown} (persisted atomically to ${filePath})`);
}

function watchFile(file, opts) {
    const debounceMs = Number.parseInt(opts.debounce || opts.debounceMs || 100, 10) || 100;
    const p = resolveEnvPath(file);
    console.log(`Watching ${p}, debounce ${debounceMs}ms`);
    const loader = new Dotenv();
    loader.on("reloaded", (config) => writeJson({ event: "reloaded", config }));
    loader.on("reloadRejected", (payload) => writeJson({ event: "reloadRejected", payload }));
    loader.watchStream({ path: p, debounceMs });
}

async function reloadFile(file, opts) {
    const p = resolveEnvPath(file);
    const loader = new Dotenv();
    const { parsed, error, errors } = await loader.configStream({ path: p, override: true, enforcePolicy: opts.enforce !== "false" });
    if (error) throw error;
    if (errors?.length) throw new Error(errors.map((e) => e.message || e).join(", "));
    printConfig(parsed || {}, opts);
}

async function cascade(file, env, opts) {
    const base = resolveEnvPath(file);
    const loader = new Dotenv();
    const { parsed, error, errors } = await loader.cascadeConfigStream({
        baseFile: base,
        env: env || process.env.NODE_ENV,
        override: true,
        enforcePolicy: opts.enforce !== "false",
    });
    if (error) throw error;
    if (errors?.length) throw new Error(errors.map((e) => e.message || e).join(", "));
    printConfig(parsed || {}, opts);
}

async function printMetrics(_, opts) {
    const loader = new Dotenv();
    console.log(await loader.getMetrics());
}

async function safeConfig(example, opts) {
    const loader = new Dotenv();
    const { error } = await loader.safeConfigAsync({ example });
    if (error) throw new Error(error.message);
    console.log("SafeConfig OK.");
}

async function listConfig(_, opts) {
    const loader = new Dotenv();
    await loader.configStream({ override: false, path: resolveEnvPath(opts.file), enforcePolicy: false });
    const config = reveal(opts) ? loader.currentConfig : maskConfig(loader.currentConfig);
    for (const [k, v] of Object.entries(config)) console.log(`${k}=${v}`);
}

function subscribeKey(key, opts) {
    if (!key) throw new Error("subscribe <key> required");
    ensureKeyCanReveal(key, opts);
    const loader = new Dotenv();
    console.log(`Subscribed to ${key}. Waiting for changes...`);
    loader.subscribe(key, (v) => console.log(`${key} changed to ${v}`));
}

async function doctor(file, opts) {
    const p = resolveEnvPath(file || opts.file);
    const schema = await loadSchema(opts.schema).catch(() => null);
    const loader = new Dotenv();
    const result = await loader.cascadeConfigStream({ baseFile: p, path: p, schema, override: false, enforcePolicy: false });
    if (result.error) throw result.error;
    const policy = await validateEnterprisePolicy(result.parsed || {}, {
        env: opts.env,
        production: opts.production === true,
        schema,
        files: [p],
        warnUnknown: opts["warn-unknown"] === true,
    });
    writeJson({ ok: policy.ok, health: loader.health(), diagnostics: policy.diagnostics });
}

function authorized(req, token) {
    if (!token) return false;
    const h = req.headers.authorization || "";
    return h === `Bearer ${token}`;
}

function sendJson(res, status, value) {
    res.statusCode = status;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify(value));
}

async function serve(portArg, opts) {
    const port = Number.parseInt(portArg || opts.port || 8080, 10) || 8080;
    const host = opts.host || "127.0.0.1";
    const token = opts.token || process.env.DOTENV_ADMIN_TOKEN || null;
    const allowConfig = opts["allow-config"] === true;
    const loader = new Dotenv();
    const logs = [];
    loader.logger = {
        info: (m, meta = {}) => logs.push({ level: "info", message: m, ...meta }),
        warn: (m, meta = {}) => logs.push({ level: "warn", message: m, ...meta }),
        error: (m, meta = {}) => logs.push({ level: "error", message: m, ...meta }),
    };
    await loader.cascadeConfigStream({ baseFile: resolveEnvPath(opts.file), override: false, enforcePolicy: false });

    const server = http.createServer(async (req, res) => {
        try {
            const url = new URL(req.url, `http://${req.headers.host || `${host}:${port}`}`);
            if (url.pathname === "/health") return sendJson(res, 200, loader.health());
            if (url.pathname === "/metrics") {
                res.setHeader("content-type", "text/plain; charset=utf-8");
                res.end(await loader.getMetrics());
                return;
            }
            if (!authorized(req, token)) return sendJson(res, 401, { error: "management token required" });
            if (url.pathname === "/config") {
                if (!allowConfig) return sendJson(res, 403, { error: "config endpoint disabled; start with --allow-config to enable redacted output" });
                return sendJson(res, 200, reveal(opts) ? loader.currentConfig : maskConfig(loader.currentConfig));
            }
            if (url.pathname === "/logs") return sendJson(res, 200, logs.slice(-100).map((entry) => maskConfig(entry)));
            sendJson(res, 404, { error: "not_found" });
        } catch (e) {
            sendJson(res, 500, { error: e.message });
        }
    });

    server.listen(port, host, () => {
        console.log(`Dotenv management server on http://${host}:${port}`);
        if (!token) console.warn("Set DOTENV_ADMIN_TOKEN or pass --token before using protected endpoints.");
    });
}

async function encryptFile(inf, outf, keyHex, opts) {
    if (!inf || !outf || !keyHex) throw new Error("encrypt <in> <out> <keyHex> required");
    const key = Buffer.from(keyHex, "hex");
    if (key.length !== 32) throw new Error("keyHex must decode to exactly 32 bytes for AES-256-GCM");

    const maxBytes = Number(opts.maxBytes || opts["max-bytes"] || 8 * 1024 * 1024);
    const st = await fsp.stat(inf);
    if (st.size > maxBytes) throw new Error(`Refusing to encrypt ${st.size} bytes into inline envelope; max is ${maxBytes}`);

    const plaintext = await fsp.readFile(inf);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    plaintext.fill(0);

    const envelope = [
        "dotenv+aesgcm:v1",
        `iv=${iv.toString("base64")}`,
        `tag=${tag.toString("base64")}`,
        `data=${ciphertext.toString("base64")}`,
    ].join(";");

    await fsp.writeFile(outf, envelope, { mode: 0o600 });
    console.log(`Encrypted to ${outf} using AES-256-GCM`);
}

async function interactive(_, opts) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ask = (q) => new Promise((r) => rl.question(q, r));
    console.log('Interactive mode. "exit" to quit.');
    while (true) {
        const line = (await ask("> ")).trim();
        if (line === "exit") break;
        const [c, ...rest] = line.split(/\s+/);
        await dispatchCommand(c, rest);
    }
    rl.close();
}

function printHelp() {
    console.log(`Usage: dotenv-stream <command> [--flag value] [args...]

Commands:
  lint <file> --schema <schema-file>       Lint .env file against schema and enterprise policy
  dump [file] [--reveal]                   Dump merged configuration, redacted by default
  validate <example-file>                  Validate .env.example
  get <key> [--reveal]                     Get a config variable; secrets require --reveal
  set <key> <value> [--file <path>]        Atomically set a config variable on disk
  watch [file] --debounce <ms>             Watch file for transactional reloads
  reload [file] [--reveal]                 Force a single reload
  cascade [baseFile] [env] [--reveal]      Cascade base and env-specific files
  doctor [file] [--schema <file>]          Health + production-policy diagnostics
  metrics                                  Print Prometheus metrics
  safe <example>                           SafeConfig example validation
  list [--reveal]                          List current config, redacted by default
  subscribe <key> [--reveal]               Watch key changes
  serve [port] [--token x]                 Local management server; /config disabled by default
  encrypt <in> <out> <keyHex>              Encrypt a file with AES-256-GCM envelope
  interactive                              Interactive REPL mode
  help                                     Show this help message
`);
}

const aliasMap = {
    l: "lint", d: "dump", v: "validate", g: "get", s: "set", w: "watch", r: "reload",
    c: "cascade", m: "metrics", i: "interactive", h: "help", "?": "help", cfg: "dump",
    vld: "validate", rl: "reload", cs: "cascade", mt: "metrics", ls: "list", sub: "subscribe",
    srv: "serve", enc: "encrypt", sf: "safe", doc: "doctor",
};

const commands = {
    lint: { fn: lint, args: ["file"] },
    dump: { fn: dump, args: ["file"] },
    validate: { fn: validate, args: ["example"] },
    get: { fn: getKey, args: ["key"] },
    set: { fn: setKey, args: ["key", "value"] },
    watch: { fn: watchFile, args: ["file"] },
    reload: { fn: reloadFile, args: ["file"] },
    cascade: { fn: cascade, args: ["file", "env"] },
    doctor: { fn: doctor, args: ["file"] },
    metrics: { fn: printMetrics },
    safe: { fn: safeConfig, args: ["example"] },
    list: { fn: listConfig },
    subscribe: { fn: subscribeKey, args: ["key"] },
    serve: { fn: serve, args: ["port"] },
    encrypt: { fn: encryptFile, args: ["in", "out", "keyHex"] },
    interactive: { fn: interactive },
    help: { fn: printHelp },
};

async function dispatchCommand(rawCmd, rawArgs) {
    const cmd = aliasMap[rawCmd] || rawCmd;
    const cmdDef = commands[cmd] || commands.help;
    const { params, opts } = parseArgs(rawArgs, cmdDef);
    await cmdDef.fn(...params, opts);
}

const argv = process.argv.slice(2);
const [rawCmd, ...rest] = argv;

(async () => {
    try {
        if (!rawCmd) printHelp();
        else await dispatchCommand(rawCmd, rest);
    } catch (err) {
        console.error("Error:", err.message);
        process.exit(1);
    }
})();
