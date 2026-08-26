#!/usr/bin/env node
import { promises as fs } from "node:fs";
import path from "node:path";

import { Lexer } from "../resources/assets/js/reactive/parser/Lexer.js";
import { Parser } from "../resources/assets/js/reactive/parser/Parser.js";
import { Compiler } from "../resources/assets/js/reactive/compiler/Compiler.js";

const ROOT = process.cwd();

const SRC_JS = path.join(ROOT, "resources", "assets", "js");
const SRC_VIEWS = path.join(ROOT, "resources", "views");
const OUT_BASE = path.join(ROOT, "public", "build");

const BUILD_ID =
  process.env.BUILD_ID ||
  new Date().toISOString().replace(/[:.]/g, "-"); // safe for folder names

const OUT_DIR = path.join(OUT_BASE, BUILD_ID);
const OUT_VIEWS = path.join(OUT_DIR, "views");

const VIEW_EXTS = [".rnv", ".blade.rnv", ".html"]; // compile-able templates

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function copyDir(src, dst) {
  await ensureDir(dst);
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const ent of entries) {
    const from = path.join(src, ent.name);
    const to = path.join(dst, ent.name);

    if (ent.isDirectory()) {
      await copyDir(from, to);
      continue;
    }

    // Copy only regular files
    if (ent.isFile()) {
      await ensureDir(path.dirname(to));
      await fs.copyFile(from, to);
    }
  }
}

function stripViewExt(relPath) {
  for (const ext of VIEW_EXTS) {
    if (relPath.endsWith(ext)) return relPath.slice(0, -ext.length);
  }
  return relPath;
}

async function walkFiles(dir) {
  const out = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const ent of entries) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...(await walkFiles(abs)));
    else if (ent.isFile()) out.push(abs);
  }
  return out;
}

async function compileViews() {
  // If you don't ship raw views in prod, AOT is required
  const exists = await fs
    .access(SRC_VIEWS)
    .then(() => true)
    .catch(() => false);

  if (!exists) {
    console.warn(`[build-client] No views dir found at: ${SRC_VIEWS}`);
    return { compiled: 0 };
  }

  const files = await walkFiles(SRC_VIEWS);
  const viewFiles = files.filter((f) => VIEW_EXTS.some((ext) => f.endsWith(ext)));

  let compiled = 0;

  for (const abs of viewFiles) {
    const rel = path.relative(SRC_VIEWS, abs).replaceAll(path.sep, "/");
    const baseRel = stripViewExt(rel); // e.g. docs/show
    const outFile = path.join(OUT_VIEWS, `${baseRel}.js`);

    const source = await fs.readFile(abs, "utf8");

    const lexer = new Lexer(source);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens);
    const ast = parser.parse();

    const compiler = new Compiler(ast);
    const jsCode = compiler.compile();

    await ensureDir(path.dirname(outFile));
    await fs.writeFile(outFile, jsCode, "utf8");
    compiled++;
  }

  return { compiled };
}

async function writeBuildMeta() {
  await ensureDir(OUT_DIR);

  const meta = {
    buildId: BUILD_ID,
    buildBase: `/build/${BUILD_ID}`,
    generatedAt: new Date().toISOString(),
  };

  await fs.writeFile(path.join(OUT_DIR, "build.json"), JSON.stringify(meta, null, 2), "utf8");

  // A simple pointer the server can read to know which build is current
  await ensureDir(OUT_BASE);
  await fs.writeFile(path.join(OUT_BASE, "current.json"), JSON.stringify(meta, null, 2), "utf8");
}

async function main() {
  console.log(`[build-client] BUILD_ID=${BUILD_ID}`);
  await fs.rm(OUT_DIR, { recursive: true, force: true });

  // 1) Copy ESM client sources
  await copyDir(SRC_JS, OUT_DIR);

  // 2) Compile views to AOT modules
  const stats = await compileViews();
  console.log(`[build-client] Compiled views: ${stats.compiled}`);

  // 3) Write meta
  await writeBuildMeta();

  console.log(`[build-client] Done: ${OUT_DIR}`);
}

main().catch((err) => {
  console.error("[build-client] Failed:", err);
  process.exitCode = 1;
});
