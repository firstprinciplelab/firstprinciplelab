"use strict";

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

import {
  SDSPA_STUDIO_PAGE_GENERATOR_SCHEMA,
  inferSdspaLayoutTarget,
  pageTemplate,
  moduleDefinitionTemplate,
  routeTemplate,
  viewTemplate,
  layoutViewTemplate,
} from "../../src/sdspa/studio/generation/SdspaTemplates.js";
import { SdspaGenerator } from "../../src/sdspa/studio/generation/SdspaGenerator.js";

function checkSyntax(file) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--check", file], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${file} failed syntax validation:\n${stderr}`));
    });
  });
}

test("SDSPA Studio page templates use canonical RawNode View syntax", () => {
  assert.equal(SDSPA_STUDIO_PAGE_GENERATOR_SCHEMA, 2);

  const rnv = viewTemplate("MyFirstPage", { format: "rnv" });
  assert.match(rnv, /\{\{ content \|\| '' \}\}/);
  assert.doesNotMatch(rnv, /\{\{\{/);

  const markdown = viewTemplate("MyFirstPage", { format: "markdown" });
  assert.match(markdown, /format: markdown/);
  assert.doesNotMatch(markdown, /^modules:/m);

  const layout = layoutViewTemplate("Application");
  assert.match(layout, /\{!! slot \|\| content \|\| '' !!\}/);
  assert.doesNotMatch(layout, /\{\{\{/);
});

test("generated page definitions own concrete module definitions", () => {
  const source = pageTemplate("MyFirstPage", {
    layout: "layouts.sdspa.docs",
  });

  assert.match(source, /import MyFirstPageModule from/);
  assert.match(source, /static modules = \[\s*MyFirstPageModule,/);
  assert.match(source, /static layoutTarget = [\"']#rn-docs-layout[\"'];/);

  const moduleSource = moduleDefinitionTemplate("MyFirstPage");
  assert.match(
    moduleSource,
    /static specifier = [\"']\/assets\/js\/sdspa\/app\/modules\/my-first-page\.js[\"'];/,
  );
});

test("generated route registrars normalize and execute page definitions", () => {
  const source = routeTemplate("MyFirstPage");

  assert.match(source, /MyFirstPage\.from\(MyFirstPage\)/);
  assert.match(source, /page\.resolveData/);
  assert.match(source, /page\.resolveTitle/);
  assert.match(source, /page\.resolveHead/);
  assert.match(source, /middleware: page\.middleware/);
  assert.match(source, /modules: page\.modules/);
  assert.match(source, /route\?\.name\?\.\(page\.id\)/);
});

test("layout-target inference preserves canonical documentation shells", () => {
  assert.equal(inferSdspaLayoutTarget("layouts.sdspa.docs"), "#rn-docs-layout");
  assert.equal(inferSdspaLayoutTarget("layouts/docs"), "#rn-docs-layout");
  assert.equal(inferSdspaLayoutTarget("layouts.sdspa.documentation"), "#rn-layout");
  assert.equal(inferSdspaLayoutTarget("layouts.app"), "#rn-layout");
});

test("the real generator emits an immediately usable page artifact graph", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rawnode-sdspa-page-generator-"));

  try {
    const generator = new SdspaGenerator({ root });
    const result = await generator.make("page", "MyFirstPage", {
      path: "/my-first-page",
      layout: "layouts.sdspa.docs",
      format: "rnv",
      story: true,
      test: true,
    });

    assert.equal(result.ok, true);

    const pageFile = path.join(root, "app/Sdspa/Pages/MyFirstPage.js");
    const routeFile = path.join(root, "routes/sdspa/my-first-page.js");
    const moduleFile = path.join(root, "app/Sdspa/Modules/MyFirstPageModule.js");
    const browserFile = path.join(root, "resources/assets/js/sdspa/app/modules/my-first-page.js");
    const viewFile = path.join(root, "resources/views/sdspa/pages/my-first-page.rnv");

    const [page, route, module, view] = await Promise.all([
      readFile(pageFile, "utf8"),
      readFile(routeFile, "utf8"),
      readFile(moduleFile, "utf8"),
      readFile(viewFile, "utf8"),
    ]);

    assert.match(page, /MyFirstPageModule/);
    assert.match(page, /#rn-docs-layout/);
    assert.match(route, /page\.resolveData/);
    assert.match(module, /\/assets\/js\/sdspa\/app\/modules\/my-first-page\.js/);
    assert.doesNotMatch(view, /\{\{\{/);

    await Promise.all([
      checkSyntax(pageFile),
      checkSyntax(routeFile),
      checkSyntax(moduleFile),
      checkSyntax(browserFile),
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("--without-module mode produces no orphan module artifacts", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rawnode-sdspa-page-no-module-"));

  try {
    const generator = new SdspaGenerator({ root });
    await generator.make("page", "StaticGuide", {
      format: "docs",
      layout: "layouts.docs",
      withoutModule: true,
    });

    const page = await readFile(
      path.join(root, "app/Sdspa/Pages/StaticGuide.js"),
      "utf8",
    );
    const markdown = await readFile(
      path.join(root, "resources/views/sdspa/pages/static-guide.md"),
      "utf8",
    );

    assert.match(page, /static modules = \[\];/);
    assert.doesNotMatch(page, /StaticGuideModule/);
    assert.doesNotMatch(markdown, /^modules:/m);

    await assert.rejects(
      readFile(path.join(root, "app/Sdspa/Modules/StaticGuideModule.js")),
      /ENOENT/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
