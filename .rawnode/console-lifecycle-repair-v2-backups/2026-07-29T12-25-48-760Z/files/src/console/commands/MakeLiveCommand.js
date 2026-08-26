'use strict';

// src/console/commands/MakeLiveCommand.js

import fs from "fs";
import path from "path";
import readline from "node:readline";
import colors from '#colors';

import { Command } from "../Command.js";
import { ensureDir, assertNotExists, resolveAppRoot, parseFlags } from "../utils/GeneratorUtils.js";

/**
 * make:live (Pro generator)
 * ---------------------------------------------------------------------------
 * Features:
 * - Create new LiveComponent + .rnv view from templates
 * - Optional: patch routes/web.js with Router.live(...)
 * - Optional: --prompt interactive wizard (no deps)
 * - Optional: --add mode to patch existing components (insert/update config block)
 * - Optional: glob target selection for --add (no deps)
 * - Optional: --route-only to patch routes only (no component changes)
 */

function own(obj, key) {
  return obj && Object.prototype.hasOwnProperty.call(obj, key);
}

// parseFlags() isn't perfectly consistent across generators (dashes/no-dashes),
// so we accept both forms.
function flagValue(flags, ...keys) {
  for (const k of keys) {
    if (!flags) continue;
    if (own(flags, k)) return flags[k];

    const noDashes = String(k).replace(/^--?/, "");
    if (own(flags, noDashes)) return flags[noDashes];

    const withDashes = noDashes.length ? `--${noDashes}` : noDashes;
    if (own(flags, withDashes)) return flags[withDashes];
  }
  return undefined;
}

function flagOn(flags, ...keys) {
  const v = flagValue(flags, ...keys);
  if (v === undefined) return false;
  if (v === false) return false;
  if (v === 0) return false;
  if (v === "0") return false;
  if (String(v).toLowerCase() === "false") return false;
  return true;
}

function cleanName(raw) {
  return String(raw || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/\s+/g, " ");
}

function splitSegments(raw) {
  // accept Admin/Counter, admin.counter, admin-counter, etc.
  const n = cleanName(raw).replace(/\./g, "/");
  return n.split("/").map((s) => s.trim()).filter(Boolean);
}

function toKebab(s) {
  const str = String(s || "").trim();
  if (!str) return "";
  return str
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[_\s]+/g, "-")
    .replace(/-+/g, "-")
    .toLowerCase();
}

function toPascal(s) {
  const str = String(s || "").trim();
  if (!str) return "";
  const parts = str
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("");
}

function parseCsv(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  return s.split(",").map((x) => x.trim()).filter(Boolean);
}

function safeJson(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function viewNameToRelFile(viewName) {
  // dot-notation => folder path, .rnv extension
  let v = String(viewName || "").trim();
  if (!v) return null;
  v = v.replace(/\.rnv$/i, "");
  return v.replace(/\./g, "/") + ".rnv";
}

function ensureLeadingSlash(p) {
  const s = String(p || "").trim();
  if (!s) return "/";
  return s.startsWith("/") ? s : "/" + s;
}

function applyPathTemplate(tpl, ctx = {}) {
  const t = String(tpl || "").trim();
  if (!t) return null;

  const name = String(ctx.name ?? "").trim();
  const pathPart = String(ctx.path ?? "").trim();
  const key = String(ctx.key ?? "").trim();
  const className = String(ctx.className ?? "").trim();

  let out = t
    .replace(/\{name\}/g, name)
    .replace(/\{path\}/g, pathPart)
    .replace(/\{key\}/g, key)
    .replace(/\{class\}/g, className);

  // collapse duplicate slashes
  out = out.replace(/\/{2,}/g, "/");

  return ensureLeadingSlash(out);
}

function relImport(fromFileAbs, toFileAbs) {
  // ESM import path relative from one file to another
  try {
    const fromDir = path.dirname(fromFileAbs);
    let rel = path.relative(fromDir, toFileAbs).replace(/\\/g, "/");
    if (!rel.startsWith(".")) rel = "./" + rel;
    return rel;
  } catch {
    return null;
  }
}

function isTty() {
  return !!process.stdin.isTTY && !!process.stdout.isTTY;
}

function collectMultiFlagValues(argv, name) {
  // supports:
  // --file=a
  // --file a
  // --file=a,b,c
  // repeated occurrences
  const out = [];
  const key = String(name).replace(/^--?/, "");
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (typeof a !== "string") continue;

    if (a === `--${key}` || a === `-${key}`) {
      const next = argv[i + 1];
      if (next && typeof next === "string" && !next.startsWith("-")) out.push(next);
      i++;
      continue;
    }

    if (a.startsWith(`--${key}=`)) {
      out.push(a.slice(`--${key}=`.length));
      continue;
    }
  }

  // allow csv in a single value
  const flattened = [];
  for (const v of out) {
    const parts = String(v).split(",").map((x) => x.trim()).filter(Boolean);
    flattened.push(...parts);
  }
  return flattened;
}

/* ---------------- templates / help ---------------- */

const LIVE_TEMPLATES = ["blank", "counter", "list", "crud", "chat"];
const LIVE_SCOPES = ["global", "room", "user"];

function printMakeLiveHelp() {
  console.log(`
Usage:
  node raw make:live {name} [options]

Core:
  --template=${LIVE_TEMPLATES.join("|")}
  --dir=app/Http/Live
  --views=resources/views
  --key=counter
  --view=live.counter
  --force
  --dry-run

CRUD template:
  --model=Product
  --columns='name:string!,price:number,sku:string'
  --make-model        --model-dir=app/Models
  --make-service      --service-dir=app/Services
  --make-repo         --repo-dir=app/Repositories
    - csv format: name[:type][!]
    - supported types: string|number|boolean

Persistence:
  --persist
  --scope=${LIVE_SCOPES.join("|")}
  --persist-key=counter:main
  --persist-fields=count,rev
  --persist-lock=true|false

Broadcast:
  --broadcast
  --broadcast-room=sales
  --broadcast-fields=count,rev

Routes:
  --route
  --path=/counter
  --path-template="/admin/{name}"   (placeholders: {name} {path} {class} {key})
  --room=sales
  --props='{"count":0}'
  --route-only     (patch routes/web.js only; do not create or patch components)

Patch existing components:
  --add
  --file=app/Http/Live/Counter.js
  --glob=app/Http/Live/**/*.js

Interactive:
  --prompt
  --help
  --list-templates
`);
}

/* ---------------- globbing (no deps) ---------------- */

function hasGlobChars(p) {
  return /[*?\[]/.test(String(p || ""));
}

function normalizeToPosix(p) {
  return String(p || "").replace(/\\/g, "/");
}

function globToRegExp(glob) {
  // minimal glob: *, **, ?, []
  // - *  => any chars except '/'
  // - ** => any chars including '/'
  // - ?  => single char except '/'
  // - [abc] basic char class (passed through)
  let g = normalizeToPosix(glob);

  let re = "^";
  for (let i = 0; i < g.length; i++) {
    const ch = g[i];

    // ** (double star)
    if (ch === "*" && g[i + 1] === "*") {
      // skip next star
      i++;
      // if followed by '/', swallow it too
      if (g[i + 1] === "/") i++;
      re += ".*";
      continue;
    }

    if (ch === "*") {
      re += "[^/]*";
      continue;
    }

    if (ch === "?") {
      re += "[^/]";
      continue;
    }

    if (ch === "[") {
      // copy until closing bracket or end
      let j = i + 1;
      let cls = "";
      while (j < g.length && g[j] !== "]") {
        cls += g[j];
        j++;
      }
      if (j < g.length && g[j] === "]") {
        re += "[" + cls.replace(/\\/g, "\\\\") + "]";
        i = j;
        continue;
      }
      // unmatched [ => escape
      re += "\\[";
      continue;
    }

    // escape regex special
    if ("\\.()+^$|{}".includes(ch)) re += "\\" + ch;
    else re += ch;
  }
  re += "$";
  return new RegExp(re);
}

function walkFiles(dirAbs, opts = {}) {
  const out = [];
  const skip = opts.skip || ((name) => name === "node_modules" || name === ".git" || name === "dist" || name === "build");
  const stack = [dirAbs];

  while (stack.length) {
    const cur = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const ent of entries) {
      const name = ent.name;
      if (ent.isDirectory()) {
        if (skip && skip(name)) continue;
        stack.push(path.join(cur, name));
      } else if (ent.isFile()) {
        out.push(path.join(cur, name));
      }
    }
  }

  return out;
}

function expandGlob(rootAbs, pattern) {
  const pat = normalizeToPosix(pattern);
  const rx = globToRegExp(pat);

  // Find a reasonable base directory: prefix before first glob char
  const idx = pat.search(/[*?\[]/);
  const prefix = idx === -1 ? pat : pat.slice(0, idx);
  const base = prefix.includes("/") ? prefix.slice(0, prefix.lastIndexOf("/")) : "";
  const baseAbs = base ? path.resolve(rootAbs, base) : rootAbs;

  const files = walkFiles(baseAbs);
  const matches = [];
  for (const f of files) {
    const rel = normalizeToPosix(path.relative(rootAbs, f));
    if (rx.test(rel)) matches.push(f);
  }
  return matches;
}

function uniq(arr) {
  return Array.from(new Set(arr));
}

/* ---------------- crud columns parsing ---------------- */

function normalizeColumns(columnsRaw) {
  // returns: [{name,type,required}]
  if (!columnsRaw) return null;

  if (Array.isArray(columnsRaw)) {
    return columnsRaw
      .map((c) => {
        if (!c || typeof c !== "object") return null;
        const name = String(c.name || "").trim();
        if (!name) return null;
        const type = String(c.type || "string").trim().toLowerCase();
        const required = !!c.required;
        return { name, type, required };
      })
      .filter(Boolean);
  }

  // JSON string?
  const fromJson = safeJson(columnsRaw);
  if (Array.isArray(fromJson)) return normalizeColumns(fromJson);

  // csv: name[:type][!]
  const parts = parseCsv(columnsRaw) || [];
  const out = [];
  for (const p of parts) {
    const raw = String(p).trim();
    if (!raw) continue;

    const req = raw.endsWith("!");
    const inner = req ? raw.slice(0, -1) : raw;

    const [nameRaw, typeRaw] = inner.split(":").map((x) => String(x || "").trim()).filter(Boolean);

    const name = nameRaw || "";
    if (!name) continue;

    const type = (typeRaw || "string").toLowerCase();
    out.push({ name, type, required: req });
  }
  return out.length ? out : null;
}

/* ---------------- generation: component + view ---------------- */

function buildComponentSource(opts) {
  const {
    className,
    componentKey,
    viewName,
    template,

    // crud template
    modelName,
    columns,

    // persistence + broadcast
    persist,
    persistScope,
    persistKey,
    persistFields,
    persistLock,

    broadcast,
    broadcastRoom,
    broadcastFields,
  } = opts;

  const colArr = normalizeColumns(columns) || null;
  const model = modelName ? String(modelName).trim() : null;

  const lines = [];

  lines.push("'use strict';");
  lines.push("");
  lines.push('import { LiveComponent } from "#live";');
  lines.push("");
  lines.push(`export default class ${className} extends LiveComponent {`);
  lines.push(`  static key = ${componentKey ? JSON.stringify(componentKey) : "null"};`);
  lines.push(`  static view = ${viewName ? JSON.stringify(viewName) : "null"};`);

  // Persistence + broadcast flags
  lines.push("");
  lines.push("  // --- Persistence (optional) ---");
  lines.push(`  static shouldPersist = ${persist ? "true" : "false"};`);
  lines.push(`  static persistScope = ${JSON.stringify(persistScope || "global")};`);
  lines.push(`  static persistKey = ${persistKey ? JSON.stringify(persistKey) : "null"};`);
  lines.push(`  static persistFields = ${persistFields ? JSON.stringify(persistFields) : "null"};`);
  if (typeof persistLock === "boolean") {
    lines.push(`  static persistLock = ${persistLock ? "true" : "false"};`);
  }

  lines.push("");
  lines.push("  // --- Broadcast (optional) ---");
  lines.push(`  static shouldBroadcast = ${broadcast ? "true" : "false"};`);
  lines.push(`  static broadcastRoom = ${broadcastRoom ? JSON.stringify(broadcastRoom) : "null"};`);
  lines.push(`  static broadcastFields = ${broadcastFields ? JSON.stringify(broadcastFields) : "null"};`);

  if (template === "crud") {
    lines.push("");
    lines.push("  // --- CRUD scaffold ---");
    lines.push(`  static model = ${JSON.stringify(model || className)};`);
    lines.push(`  static columns = ${JSON.stringify(colArr || [
      { name: "name", type: "string", required: true },
      { name: "price", type: "number", required: false },
    ], null, 2).replace(/\n/g, "\n  ")};`);
  }

  lines.push("");
  lines.push("  async mount(props = {}) {");
  if (template === "counter") {
    lines.push("    await super.mount({ count: 0, ...props });");
    lines.push("    const n = Number(this.state.count);");
    lines.push("    this.state.count = Number.isFinite(n) ? n : 0;");
    lines.push("    return this;");
  } else if (template === "list") {
    lines.push("    await super.mount({ items: [], input: \"\", ...props });");
    lines.push("    if (!Array.isArray(this.state.items)) this.state.items = [];");
    lines.push("    if (this.state.input == null) this.state.input = \"\";");
    lines.push("    return this;");
  } else if (template === "chat") {
    lines.push("    await super.mount({ messages: [], message: \"\", ...props });");
    lines.push("    if (!Array.isArray(this.state.messages)) this.state.messages = [];");
    lines.push("    if (this.state.message == null) this.state.message = \"\";");
    lines.push("    return this;");
  } else if (template === "crud") {
    lines.push("    await super.mount({ items: [], editingId: null, errors: {}, ...props });");
    lines.push("    if (!Array.isArray(this.state.items)) this.state.items = [];");
    lines.push("    if (this.state.errors == null || typeof this.state.errors !== 'object') this.state.errors = {};");
    lines.push("    if (this.state.editingId === undefined) this.state.editingId = null;");
    const cols = colArr || [
      { name: "name", type: "string", required: true },
      { name: "price", type: "number", required: false },
    ];
    for (const c of cols) {
      const key = `form_${c.name}`;
      lines.push(`    if (this.state.${key} == null) this.state.${key} = \"\";`);
    }
    lines.push("    return this;");
  } else {
    lines.push("    await super.mount(props);");
    lines.push("    return this;");
  }
  lines.push("  }");

  if (template === "counter") {
    lines.push("");
    lines.push("  increment() {");
    lines.push("    this.state.count++;");
    lines.push("  }");
    lines.push("");
    lines.push("  decrement() {");
    lines.push("    this.state.count--;"); 
    lines.push("  }");
    lines.push("");
    lines.push("  reset() {");
    lines.push("    this.state.count = 0;");
    lines.push("  }");
  }

  if (template === "list") {
    lines.push("");
    lines.push("  add() {");
    lines.push("    const v = String(this.state.input || \"\").trim();");
    lines.push("    if (!v) return;");
    lines.push("    this.state.items.push(v);");
    lines.push("    this.state.input = \"\";");
    lines.push("  }");
    lines.push("");
    lines.push("  remove(idx) {");
    lines.push("    const i = Number(idx);");
    lines.push("    if (!Number.isFinite(i)) return;");
    lines.push("    this.state.items.splice(i, 1);");
    lines.push("  }");
  }

  if (template === "chat") {
    lines.push("");
    lines.push("  send() {");
    lines.push("    const msg = String(this.state.message || \"\").trim();");
    lines.push("    if (!msg) return;");
    lines.push("    this.state.messages.push({ at: Date.now(), text: msg });");
    lines.push("    this.state.message = \"\";");
    lines.push("  }");
    lines.push("");
    lines.push("  clear() {");
    lines.push("    this.state.messages = [];");
    lines.push("  }");
  }

  if (template === "crud") {
    const cols = colArr || [
      { name: "name", type: "string", required: true },
      { name: "price", type: "number", required: false },
    ];

    lines.push("");
    lines.push("  _nextId() {");
    lines.push("    // simple monotonic id (works with persistence)");
    lines.push("    const cur = Number(this.state.__id || 0);");
    lines.push("    const next = Number.isFinite(cur) ? cur + 1 : 1;");
    lines.push("    this.state.__id = next;");
    lines.push("    return next;");
    lines.push("  }");

    lines.push("");
    lines.push("  _readForm() {");
    lines.push("    const data = {};");
    for (const c of cols) {
      const k = `form_${c.name}`;
      lines.push(`    data[${JSON.stringify(c.name)}] = this.state.${k};`);
    }
    lines.push("    return data;");
    lines.push("  }");

    lines.push("");
    lines.push("  validate(input) {");
    lines.push("    // Validation stub (extend as needed)");
    lines.push("    const errors = {};");
    lines.push("    const cols = this.constructor.columns || [];");
    lines.push("    for (const c of cols) {");
    lines.push("      const name = c && c.name ? String(c.name) : \"\";");
    lines.push("      if (!name) continue;");
    lines.push("      const type = c.type ? String(c.type).toLowerCase() : \"string\";");
    lines.push("      const required = !!c.required;");
    lines.push("      const v = input ? input[name] : undefined;");
    lines.push("      if (required && (v == null || String(v).trim() === \"\")) {");
    lines.push("        errors[name] = \"Required\";");
    lines.push("        continue;");
    lines.push("      }");
    lines.push("      if (type === \"number\" && v != null && String(v).trim() !== \"\") {");
    lines.push("        const n = Number(v);");
    lines.push("        if (!Number.isFinite(n)) errors[name] = \"Must be a number\";");
    lines.push("      }");
    lines.push("      if (type === \"boolean\" && v != null && typeof v !== \"boolean\") {");
    lines.push("        // allow 'true'/'false' from inputs");
    lines.push("        const s = String(v).toLowerCase();");
    lines.push("        if (!(s === \"true\" || s === \"false\")) errors[name] = \"Must be true/false\";");
    lines.push("      }");
    lines.push("    }");
    lines.push("    return errors;");
    lines.push("  }");

    lines.push("");
    lines.push("  save() {");
    lines.push("    const input = this._readForm();");
    lines.push("    const errors = this.validate(input);");
    lines.push("    this.state.errors = errors;");
    lines.push("    if (errors && Object.keys(errors).length) return;");
    lines.push("");
    lines.push("    const id = this.state.editingId;");
    lines.push("    if (id != null) {");
    lines.push("      const idx = this.state.items.findIndex((x) => x && x.id === id);");
    lines.push("      if (idx !== -1) this.state.items[idx] = { ...this.state.items[idx], ...input, id };");
    lines.push("    } else {");
    lines.push("      this.state.items.push({ id: this._nextId(), ...input });");
    lines.push("    }");
    lines.push("");
    for (const c of cols) {
      lines.push(`    this.state.form_${c.name} = \"\";`);
    }
    lines.push("    this.state.editingId = null;");
    lines.push("  }");

    lines.push("");
    lines.push("  edit(id) {");
    lines.push("    const needle = Number.isFinite(Number(id)) ? Number(id) : id;");
    lines.push("    const item = this.state.items.find((x) => x && x.id === needle);");
    lines.push("    if (!item) return;");
    for (const c of cols) {
      lines.push(`    this.state.form_${c.name} = item[${JSON.stringify(c.name)}] ?? \"\";`);
    }
    lines.push("    this.state.editingId = item.id;");
    lines.push("    this.state.errors = {};");
    lines.push("  }");

    lines.push("");
    lines.push("  destroy(id) {");
    lines.push("    const needle = Number.isFinite(Number(id)) ? Number(id) : id;");
    lines.push("    const idx = this.state.items.findIndex((x) => x && x.id === needle);");
    lines.push("    if (idx === -1) return;");
    lines.push("    this.state.items.splice(idx, 1);");
    lines.push("    if (this.state.editingId === needle) {");
    for (const c of cols) {
      lines.push(`      this.state.form_${c.name} = \"\";`);
    }
    lines.push("      this.state.editingId = null;");
    lines.push("      this.state.errors = {};");
    lines.push("    }");
    lines.push("  }");

    lines.push("");
    lines.push("  cancelEdit() {");
    for (const c of cols) {
      lines.push(`    this.state.form_${c.name} = \"\";`);
    }
    lines.push("    this.state.editingId = null;");
    lines.push("    this.state.errors = {};");
    lines.push("  }");
  }

  if (template === "blank") {
    lines.push("");
    lines.push("  // TODO: add actions (methods) that you call from rn:click / listeners");
  }

  lines.push("}");
  lines.push("");

  return lines.join("\n");
}

function buildViewSource(opts) {
  const { className, template, modelName, columns } = opts;

  const colArr = normalizeColumns(columns) || null;
  const cols = colArr || [
    { name: "name", type: "string", required: true },
    { name: "price", type: "number", required: false },
  ];
  const model = modelName ? String(modelName).trim() : className;

  if (template === "counter") {
    return [
      `<div class="rn-live-counter">`,
      `  <h3>${className}</h3>`,
      `  <div style="display:flex; gap:.5rem; align-items:center;">`,
      `    <button type="button" rn:click="decrement">-</button>`,
      `    <strong style="min-width:3rem; text-align:center">{{ count }}</strong>`,
      `    <button type="button" rn:click="increment">+</button>`,
      `    <button type="button" rn:click="reset">Reset</button>`,
      `  </div>`,
      `</div>`,
      ``,
    ].join("\n");
  }

  if (template === "list") {
    return [
      `<div class="rn-live-list">`,
      `  <h3>${className}</h3>`,
      `  <div style="display:flex; gap:.5rem; align-items:center;">`,
      `    <input rn:model="input" placeholder="Add item..." />`,
      `    <button type="button" rn:click="add">Add</button>`,
      `  </div>`,
      `  <ul>`,
      `    @foreach(items as item, idx)`,
      `      <li style="display:flex; gap:.5rem; align-items:center;">`,
      `        <span>{{ item }}</span>`,
      `        <button type="button" rn:click="remove({{ idx }})">Remove</button>`,
      `      </li>`,
      `    @endforeach`,
      `  </ul>`,
      `</div>`,
      ``,
    ].join("\n");
  }

  if (template === "chat") {
    return [
      `<div class="rn-live-chat">`,
      `  <h3>${className}</h3>`,
      `  <div style="display:flex; gap:.5rem; align-items:center;">`,
      `    <input rn:model="message" placeholder="Type message..." />`,
      `    <button type="button" rn:click="send">Send</button>`,
      `    <button type="button" rn:click="clear">Clear</button>`,
      `  </div>`,
      `  <div style="margin-top:1rem;">`,
      `    @foreach(messages as m)`,
      `      <div style="padding:.25rem 0;">`,
      `        <small>{{ m.at }}</small>`,
      `        <div>{{ m.text }}</div>`,
      `      </div>`,
      `    @endforeach`,
      `  </div>`,
      `</div>`,
      ``,
    ].join("\n");
  }

  if (template === "crud") {
    const lines = [];
    lines.push(`<div class="rn-live-crud">`);
    lines.push(`  <h3>${model} CRUD</h3>`);
    lines.push(``);
    lines.push(`  @if(errors && Object.keys(errors).length)`);
    lines.push(`    <div style="padding:.5rem; border:1px solid #ddd; margin:.5rem 0;">`);
    lines.push(`      <strong>Validation:</strong>`);
    lines.push(`      <ul>`);
    lines.push(`        @foreach(Object.entries(errors) as pair)`);
    lines.push(`          <li><code>{{ pair[0] }}</code>: {{ pair[1] }}</li>`);
    lines.push(`        @endforeach`);
    lines.push(`      </ul>`);
    lines.push(`    </div>`);
    lines.push(`  @endif`);
    lines.push(``);

    lines.push(`  <div style="display:grid; gap:.5rem; max-width:520px;">`);
    for (const c of cols) {
      const label = c.name.charAt(0).toUpperCase() + c.name.slice(1);
      lines.push(`    <label style="display:grid; gap:.25rem;">`);
      lines.push(`      <span>${label}${c.required ? " *" : ""}</span>`);
      const typeAttr = c.type === "number" ? "number" : "text";
      lines.push(`      <input type="${typeAttr}" rn:model="form_${c.name}" placeholder="${label}" />`);
      lines.push(`    </label>`);
    }
    lines.push(``);
    lines.push(`    <div style="display:flex; gap:.5rem;">`);
    lines.push(`      <button type="button" rn:click="save">@if(editingId != null)Update@endif @if(editingId == null)Create@endif</button>`);
    lines.push(`      <button type="button" rn:click="cancelEdit">Clear</button>`);
    lines.push(`    </div>`);
    lines.push(`  </div>`);
    lines.push(``);

    lines.push(`  <hr style="margin:1rem 0;" />`);
    lines.push(`  <h4>Items</h4>`);
    lines.push(`  <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse; width:100%; max-width:720px;">`);
    lines.push(`    <thead>`);
    lines.push(`      <tr>`);
    lines.push(`        <th>ID</th>`);
    for (const c of cols) lines.push(`        <th>${c.name}</th>`);
    lines.push(`        <th>Actions</th>`);
    lines.push(`      </tr>`);
    lines.push(`    </thead>`);
    lines.push(`    <tbody>`);
    lines.push(`      @foreach(items as item)`);
    lines.push(`        <tr>`);
    lines.push(`          <td>{{ item.id }}</td>`);
    for (const c of cols) lines.push(`          <td>{{ item.${c.name} }}</td>`);
    lines.push(`          <td style="display:flex; gap:.5rem;">`);
    lines.push(`            <button type="button" rn:click="edit({{ item.id }})">Edit</button>`);
    lines.push(`            <button type="button" rn:click="destroy({{ item.id }})">Delete</button>`);
    lines.push(`          </td>`);
    lines.push(`        </tr>`);
    lines.push(`      @endforeach`);
    lines.push(`    </tbody>`);
    lines.push(`  </table>`);
    lines.push(`</div>`);
    lines.push(``);
    return lines.join("\n");
  }

  // blank
  return [
    `<div class="rn-live-component">`,
    `  <h3>${className}</h3>`,
    `  <p>TODO: edit this view.</p>`,
    `</div>`,
    ``,
  ].join("\n");
}

function buildModelSource(opts) {
  const modelClassName = String(opts?.modelClassName || "Model").trim() || "Model";
  const columns = Array.isArray(opts?.columns) ? opts.columns : [];

  const cols = columns.map((c) => ({
    name: String(c?.name || "").trim(),
    label: String(c?.label || "").trim(),
    type: String(c?.type || "string").trim(),
    required: !!c?.required,
    default: c?.default,
  })).filter((c) => c.name);

  const kebab = toKebab(modelClassName);

  const lines = [];
  lines.push("'use strict';");
  lines.push("");
  lines.push(`// Generated model stub for ${modelClassName}`);
  lines.push(`// TODO: wire to your actual DB/ORM layer (this is a framework-agnostic helper).`);
  lines.push("");
  lines.push(`export default class ${modelClassName} {`);
  lines.push(`  static entity = ${JSON.stringify(kebab)};`);
  lines.push(`  static columns = ${JSON.stringify(cols, null, 2).replace(/\n/g, "\n  ")};`);
  lines.push("");
  lines.push("  constructor(data = {}) {");
  lines.push("    Object.assign(this, data || {});");
  lines.push("  }");
  lines.push("");
  lines.push("  // Simple validation/coercion stub. Returns { ok, data, errors }");
  lines.push("  static validate(input = {}, opts = {}) {");
  lines.push("    const partial = !!opts.partial;");
  lines.push("    const out = {};");
  lines.push("    const errors = {};");
  lines.push("");
  lines.push("    for (const col of this.columns) {");
  lines.push("      const k = col.name;");
  lines.push("      const v = input ? input[k] : undefined;");
  lines.push("");
  lines.push("      if (!partial && col.required && (v === undefined || v === null || v === '')) {");
  lines.push("        errors[k] = 'required';");
  lines.push("        continue;");
  lines.push("      }");
  lines.push("");
  lines.push("      if (v === undefined || v === null || v === '') {");
  lines.push("        if (col.default !== undefined) out[k] = col.default;");
  lines.push("        continue;");
  lines.push("      }");
  lines.push("");
  lines.push("      switch (col.type) {");
  lines.push("        case 'number': {");
  lines.push("          const n = Number(v);");
  lines.push("          if (!Number.isFinite(n)) errors[k] = 'number';");
  lines.push("          else out[k] = n;");
  lines.push("          break;");
  lines.push("        }");
  lines.push("        case 'boolean': {");
  lines.push("          if (v === 'false' || v === '0') out[k] = false;");
  lines.push("          else out[k] = !!v;");
  lines.push("          break;");
  lines.push("        }");
  lines.push("        case 'json': {");
  lines.push("          if (typeof v === 'string') {");
  lines.push("            try { out[k] = JSON.parse(v); } catch { errors[k] = 'json'; }");
  lines.push("          } else out[k] = v;");
  lines.push("          break;");
  lines.push("        }");
  lines.push("        default:");
  lines.push("          out[k] = String(v);");
  lines.push("      }");
  lines.push("    }");
  lines.push("");
  lines.push("    return { ok: Object.keys(errors).length === 0, data: out, errors };");
  lines.push("  }");
  lines.push("}");
  lines.push("");

  return lines.join('\n');
}

function buildCrudRepoSource(opts) {
  const repoClassName = String(opts?.repoClassName || "Repo").trim() || "Repo";
  const modelClassName = String(opts?.modelClassName || "Model").trim() || "Model";
  const modelImport = String(opts?.modelImport || "").trim();
  const columns = Array.isArray(opts?.columns) ? opts.columns : [];

  const kebab = toKebab(modelClassName);
  const keyBase = `rawnode:crud:${kebab}`;

  const lines = [];
  lines.push("'use strict';");
  lines.push("");
  if (modelImport) lines.push(`import ${modelClassName} from ${JSON.stringify(modelImport)};`);
  lines.push("");
  lines.push(`// Generated Redis/memory Repo stub for ${modelClassName}`);
  lines.push(`// Keys: ${keyBase}:items (json array), ${keyBase}:id (auto increment)`);
  lines.push("");
  lines.push(`const ITEMS_KEY = ${JSON.stringify(keyBase + ":items")};`);
  lines.push(`const ID_KEY    = ${JSON.stringify(keyBase + ":id")};`);
  lines.push("");
  lines.push(`export default class ${repoClassName} {`);
  lines.push("  constructor(app) {");
  lines.push("    this.app = app || null;");
  lines.push("  }");
  lines.push("");
  lines.push("  _redis() {");
  lines.push("    try { return this.app?.resolve?.('redis') ?? null; } catch { return null; }");
  lines.push("  }");
  lines.push("");
  lines.push("  async _load() {");
  lines.push("    const redis = this._redis();");
  lines.push("    if (redis?.get) {");
  lines.push("      const raw = await redis.get(ITEMS_KEY);");
  lines.push("      if (!raw) return [];");
  lines.push("      try { return JSON.parse(raw) || []; } catch { return []; }");
  lines.push("    }");
  lines.push("    // memory fallback");
  lines.push("    const mem = (this.constructor.__mem ||= { items: [], id: 0 });");
  lines.push("    return Array.isArray(mem.items) ? mem.items.slice() : [];");
  lines.push("  }");
  lines.push("");
  lines.push("  async _save(items) {");
  lines.push("    const redis = this._redis();");
  lines.push("    const arr = Array.isArray(items) ? items : [];");
  lines.push("    if (redis?.set) {");
  lines.push("      await redis.set(ITEMS_KEY, JSON.stringify(arr));");
  lines.push("      return;");
  lines.push("    }");
  lines.push("    const mem = (this.constructor.__mem ||= { items: [], id: 0 });");
  lines.push("    mem.items = arr.slice();");
  lines.push("  }");
  lines.push("");
  lines.push("  async _nextId() {");
  lines.push("    const redis = this._redis();");
  lines.push("    if (redis?.sendCommand) {");
  lines.push("      const raw = await redis.sendCommand(['INCR', ID_KEY]);");
  lines.push("      const n = Number(raw);");
  lines.push("      return Number.isFinite(n) ? Math.trunc(n) : Date.now();");
  lines.push("    }");
  lines.push("    const mem = (this.constructor.__mem ||= { items: [], id: 0 });");
  lines.push("    mem.id = (mem.id || 0) + 1;");
  lines.push("    return mem.id;");
  lines.push("  }");
  lines.push("");
  lines.push("  async list() {");
  lines.push("    return await this._load();");
  lines.push("  }");
  lines.push("");
  lines.push("  async find(id) {");
  lines.push("    const items = await this._load();");
  lines.push("    const nid = Number(id);");
  lines.push("    return items.find((x) => Number(x?.id) === nid) || null;");
  lines.push("  }");
  lines.push("");
  lines.push("  async create(attrs) {");
  if (modelImport) {
    lines.push("    const v = " + modelClassName + ".validate(attrs || {});");
    lines.push("    if (!v.ok) return { ok: false, errors: v.errors };");
    lines.push("    const data = v.data;");
  } else {
    lines.push("    const data = attrs || {};");
  }
  lines.push("    const items = await this._load();");
  lines.push("    const id = await this._nextId();");
  lines.push("    const row = { id, ...data };");
  lines.push("    items.push(row);");
  lines.push("    await this._save(items);");
  lines.push("    return { ok: true, data: row };");
  lines.push("  }");
  lines.push("");
  lines.push("  async update(id, attrs) {");
  if (modelImport) {
    lines.push("    const v = " + modelClassName + ".validate(attrs || {}, { partial: true });");
    lines.push("    if (!v.ok) return { ok: false, errors: v.errors };");
    lines.push("    const data = v.data;");
  } else {
    lines.push("    const data = attrs || {};");
  }
  lines.push("    const items = await this._load();");
  lines.push("    const nid = Number(id);");
  lines.push("    const idx = items.findIndex((x) => Number(x?.id) === nid);");
  lines.push("    if (idx === -1) return { ok: false, error: 'not_found' };");
  lines.push("    items[idx] = { ...items[idx], ...data, id: nid };");
  lines.push("    await this._save(items);");
  lines.push("    return { ok: true, data: items[idx] };");
  lines.push("  }");
  lines.push("");
  lines.push("  async remove(id) {");
  lines.push("    const items = await this._load();");
  lines.push("    const nid = Number(id);");
  lines.push("    const next = items.filter((x) => Number(x?.id) !== nid);");
  lines.push("    await this._save(next);");
  lines.push("    return { ok: true };");
  lines.push("  }");
  lines.push("}");
  lines.push("");

  return lines.join('\n');
}

function buildCrudServiceSource(opts) {
  const serviceClassName = String(opts?.serviceClassName || "Service").trim() || "Service";
  const modelClassName = String(opts?.modelClassName || "Model").trim() || "Model";
  const modelImport = String(opts?.modelImport || "").trim();
  const repoClassName = String(opts?.repoClassName || "").trim();
  const repoImport = String(opts?.repoImport || "").trim();

  const lines = [];
  lines.push("'use strict';");
  lines.push("");
  if (modelImport) lines.push(`import ${modelClassName} from ${JSON.stringify(modelImport)};`);
  if (repoImport && repoClassName) lines.push(`import ${repoClassName} from ${JSON.stringify(repoImport)};`);
  lines.push("");
  lines.push(`// Generated Service stub for ${modelClassName}`);
  lines.push(`// TODO: wire business rules, auth, and real storage (DB).`);
  lines.push("");
  lines.push(`export default class ${serviceClassName} {`);
  lines.push("  constructor(app) {");
  lines.push("    this.app = app || null;");
  if (repoImport && repoClassName) {
    lines.push(`    this.repo = new ${repoClassName}(app);`);
  } else {
    lines.push("    // No repo generated; using a simple in-memory fallback.");
    lines.push("    this._mem ||= { items: [], id: 0 };");
  }
  lines.push("  }");
  lines.push("");
  lines.push("  async list() {");
  if (repoImport && repoClassName) {
    lines.push("    return await this.repo.list();");
  } else {
    lines.push("    return this._mem.items.slice();");
  }
  lines.push("  }");
  lines.push("");
  lines.push("  async create(attrs) {");
  if (modelImport) {
    lines.push(`    const v = ${modelClassName}.validate(attrs || {});`);
    lines.push("    if (!v.ok) return { ok: false, errors: v.errors };");
    lines.push("    const data = v.data;");
  } else {
    lines.push("    const data = attrs || {};");
  }
  if (repoImport && repoClassName) {
    lines.push("    return await this.repo.create(data);");
  } else {
    lines.push("    this._mem.id = (this._mem.id || 0) + 1;");
    lines.push("    const row = { id: this._mem.id, ...data };");
    lines.push("    this._mem.items.push(row);");
    lines.push("    return { ok: true, data: row };");
  }
  lines.push("  }");
  lines.push("");
  lines.push("  async update(id, attrs) {");
  if (modelImport) {
    lines.push(`    const v = ${modelClassName}.validate(attrs || {}, { partial: true });`);
    lines.push("    if (!v.ok) return { ok: false, errors: v.errors };");
    lines.push("    const data = v.data;");
  } else {
    lines.push("    const data = attrs || {};");
  }
  if (repoImport && repoClassName) {
    lines.push("    return await this.repo.update(id, data);");
  } else {
    lines.push("    const nid = Number(id);");
    lines.push("    const idx = this._mem.items.findIndex((x) => Number(x?.id) === nid);");
    lines.push("    if (idx === -1) return { ok: false, error: 'not_found' };");
    lines.push("    this._mem.items[idx] = { ...this._mem.items[idx], ...data, id: nid };");
    lines.push("    return { ok: true, data: this._mem.items[idx] };");
  }
  lines.push("  }");
  lines.push("");
  lines.push("  async remove(id) {");
  if (repoImport && repoClassName) {
    lines.push("    return await this.repo.remove(id);");
  } else {
    lines.push("    const nid = Number(id);");
    lines.push("    this._mem.items = this._mem.items.filter((x) => Number(x?.id) !== nid);");
    lines.push("    return { ok: true };");
  }
  lines.push("  }");
  lines.push("}");
  lines.push("");

  return lines.join('\n');
}


function buildRouteSnippet(opts) {
  const { className, importPath, routePath, room, propsObj } = opts;

  const options = [];

  if (propsObj && typeof propsObj === "object") {
    options.push(`  props: ${JSON.stringify(propsObj, null, 2).replace(/\n/g, "\n  ")},`);
  } else {
    options.push(`  props: {},`);
  }

  if (room && String(room).trim()) {
    options.push(`  room: ${JSON.stringify(String(room).trim())},`);
  }

  return [
    `import ${className} from ${JSON.stringify(importPath)};`,
    ``,
    `Router.live(${JSON.stringify(routePath)}, ${className}, {`,
    ...options,
    `});`,
    ``,
  ].join("\n");
}

function tryPatchRoutesWeb(routesFile, snippet, { dryRun, force }) {
  if (!fs.existsSync(routesFile)) {
    return { ok: false, reason: "routes/web.js not found", changed: false, content: null };
  }

  const src = fs.readFileSync(routesFile, "utf8");

  // duplication check
  if (src.includes(snippet.trim())) {
    return { ok: true, reason: "snippet already present", changed: false, content: src };
  }

  // If not forcing, try to avoid accidental duplicates by checking route path existence
  if (!force) {
    const likelyRouteLine = snippet.split("\n").find((l) => l.includes("Router.live("));
    if (likelyRouteLine && src.includes(likelyRouteLine.trim())) {
      return {
        ok: false,
        reason: "Router.live(...) appears to already exist (use --force to append anyway)",
        changed: false,
        content: src,
      };
    }
  }

  // Insert import after last import; insert route before "export default Router" if present
  const importRE = /^import .*;[ \t]*$/gm;
  let lastImportEnd = 0;
  let m;
  while ((m = importRE.exec(src))) lastImportEnd = m.index + m[0].length;

  const exportMarker = "export default Router";
  const exportIdx = src.lastIndexOf(exportMarker);

  let out = src;

  // place import line after last import
  const importLine = snippet.split("\n")[0] + "\n";
  if (!out.includes(importLine.trim())) {
    out = out.slice(0, lastImportEnd) + "\n" + importLine + out.slice(lastImportEnd);
  }

  // place route block near bottom
  const routeBlock = "\n" + snippet.split("\n").slice(2).join("\n") + "\n"; // skip import + blank line
  if (exportIdx !== -1) {
    out = out.slice(0, exportIdx) + routeBlock + out.slice(exportIdx);
  } else {
    out = out + routeBlock;
  }

  if (!dryRun) fs.writeFileSync(routesFile, out, "utf8");
  return { ok: true, reason: "routes patched", changed: true, content: out };
}

/* ---------------- add-mode patching ---------------- */

const CFG_START = "  // --- make:live:config (auto) ---";
const CFG_END = "  // --- /make:live:config ---";

function buildConfigBlock(opts) {
  const {
    persist,
    persistScope,
    persistKey,
    persistFields,
    persistLock,

    broadcast,
    broadcastRoom,
    broadcastFields,
  } = opts;

  const lines = [];
  lines.push(CFG_START);
  lines.push(`  static shouldPersist = ${persist ? "true" : "false"};`);
  lines.push(`  static persistScope = ${JSON.stringify(persistScope || "global")};`);
  lines.push(`  static persistKey = ${persistKey ? JSON.stringify(persistKey) : "null"};`);
  lines.push(`  static persistFields = ${persistFields ? JSON.stringify(persistFields) : "null"};`);
  if (typeof persistLock === "boolean") lines.push(`  static persistLock = ${persistLock ? "true" : "false"};`);
  lines.push("");
  lines.push(`  static shouldBroadcast = ${broadcast ? "true" : "false"};`);
  lines.push(`  static broadcastRoom = ${broadcastRoom ? JSON.stringify(broadcastRoom) : "null"};`);
  lines.push(`  static broadcastFields = ${broadcastFields ? JSON.stringify(broadcastFields) : "null"};`);
  lines.push(CFG_END);
  return lines.join("\n");
}

function patchExistingComponentSource(src, configBlock) {
  if (!src || typeof src !== "string") return { changed: false, out: src, reason: "empty src" };

  // Replace existing block if present
  const startIdx = src.indexOf(CFG_START);
  const endIdx = src.indexOf(CFG_END);

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = src.slice(0, startIdx);
    const after = src.slice(endIdx + CFG_END.length);
    const out = before + configBlock + after;
    if (out === src) return { changed: false, out: src, reason: "already up to date" };
    return { changed: true, out, reason: "updated config block" };
  }

  // Insert into class body (best effort)
  const lines = src.split("\n");
  let classLine = -1;

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.includes("extends LiveComponent") && l.includes("{")) {
      classLine = i;
      break;
    }
  }

  if (classLine === -1) {
    return { changed: false, out: src, reason: "no LiveComponent class found" };
  }

  // Determine insertion point: after static view/key section if present, else after class line
  let insertAt = classLine + 1;
  for (let i = classLine + 1; i < Math.min(lines.length, classLine + 40); i++) {
    if (/^\s*static\s+view\s*=/.test(lines[i]) || /^\s*static\s+key\s*=/.test(lines[i])) {
      insertAt = i + 1;
    }
  }

  // Ensure there's a blank line around insertion
  const blockLines = configBlock.split("\n");
  lines.splice(insertAt, 0, "", ...blockLines, "");
  const out = lines.join("\n");
  return { changed: true, out, reason: "inserted config block" };
}

function resolveTargets({ rootAbs, outDir, rawName, addFiles, addGlobs }) {
  const targets = [];

  const patterns = [];
  patterns.push(...(addFiles || []));
  patterns.push(...(addGlobs || []));

  // If no explicit patterns, allow rawName to be a path/glob in --add mode
  if (!patterns.length && rawName) patterns.push(rawName);

  const outDirAbs = path.resolve(rootAbs, outDir || "app/Http/Live");

  const pushFile = (abs) => {
    try {
      const st = fs.statSync(abs);
      if (!st.isFile()) return;
    } catch {
      return;
    }
    targets.push(abs);
  };

  // If pattern is a class-ish name (no slashes, no glob), resolve to outDir path
  const looksLikeClass =
    patterns.length === 1 &&
    rawName &&
    !hasGlobChars(rawName) &&
    !rawName.includes("/") &&
    !rawName.endsWith(".js");

  if (looksLikeClass) {
    const segs = splitSegments(rawName);
    const pascalSegs = segs.map(toPascal).filter(Boolean);
    const className = pascalSegs[pascalSegs.length - 1] || rawName;
    const subDir = pascalSegs.slice(0, -1);
    const abs = path.join(outDirAbs, ...subDir, `${className}.js`);
    if (fs.existsSync(abs)) pushFile(abs);
    return uniq(targets);
  }

  for (const pat of patterns) {
    const p = String(pat || "").trim();
    if (!p) continue;

    // absolute or relative to root
    const absMaybe = path.isAbsolute(p) ? p : path.resolve(rootAbs, p);

    if (!hasGlobChars(p)) {
      // direct file
      if (fs.existsSync(absMaybe)) pushFile(absMaybe);
      continue;
    }

    // glob
    const matches = expandGlob(rootAbs, p);
    for (const m of matches) pushFile(m);
  }

  return uniq(targets);
}

function inferRouteInfoFromFile({ fileAbs, rootAbs, outDirAbs }) {
  // best-effort: if file is inside outDirAbs, build route from relative path
  let rel = normalizeToPosix(path.relative(outDirAbs, fileAbs));
  rel = rel.replace(/\.js$/i, "");
  const segs = rel.split("/").filter(Boolean);

  const className = segs.length ? segs[segs.length - 1] : path.basename(fileAbs, ".js");
  const subDir = segs.slice(0, -1);

  const kebabSegs = segs.map(toKebab).filter(Boolean);
  const defaultPath = "/" + kebabSegs.join("/");
  const importPath = path.posix.join("#app/Http/Live", ...subDir, `${className}.js`);

  return { className, subDir, defaultPath, importPath };
}

/* ---------------- prompt wizard ---------------- */

async function promptWizard(seed) {
  if (!isTty()) return seed;

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => new Promise((r) => rl.question(q, r));

  const askText = async (label, def = "") => {
    const suffix = def ? ` [${def}]` : "";
    const ans = String(await ask(`${label}${suffix}: `)).trim();
    return ans || def;
  };

  const askYesNo = async (label, defBool = false) => {
    const hint = defBool ? "Y/n" : "y/N";
    const ans = String(await ask(`${label} (${hint}): `)).trim().toLowerCase();
    if (!ans) return defBool;
    if (ans === "y" || ans === "yes" || ans === "1" || ans === "true") return true;
    if (ans === "n" || ans === "no" || ans === "0" || ans === "false") return false;
    return defBool;
  };

  const askEnum = async (label, choices, def) => {
    while (true) {
      const ans = (await askText(`${label} (${choices.join("|")})`, def)).trim();
      if (!ans) return def;
      if (choices.includes(ans)) return ans;
      console.log(`  (not a standard choice; standard: ${choices.join(", ")})`);
      return ans;
    }
  };

  const askCsv = async (label, defArrOrNull) => {
    const def = Array.isArray(defArrOrNull) ? defArrOrNull.join(",") : "";
    const raw = (await askText(label + " (csv, blank=none)", def)).trim();
    return parseCsv(raw) || null;
  };

  const askJson = async (label, defObj) => {
    const def = defObj && typeof defObj === "object" ? JSON.stringify(defObj) : "";
    while (true) {
      const raw = (await askText(label + " (json)", def)).trim();
      if (!raw) return defObj || null;
      try {
        return JSON.parse(raw);
      } catch {
        console.log("  ❌ invalid JSON, try again (or press Enter to keep default).");
      }
    }
  };

  try {
    seed.template = await askEnum("Template", LIVE_TEMPLATES, seed.template || "blank");

    seed.outDir = await askText("Component dir", seed.outDir || "app/Http/Live");
    seed.viewsDir = await askText("Views dir", seed.viewsDir || "resources/views");

    seed.componentKey = (await askText("Component key (blank=auto)", seed.componentKey || "")).trim() || null;
    seed.viewName = (await askText("View name", seed.viewName || "")).trim() || seed.viewName;

    if (seed.template === "crud") {
      seed.modelName = (await askText("CRUD model name", seed.modelName || "")).trim() || seed.modelName;
      seed.columnsRaw = (await askText("CRUD columns (csv or json)", seed.columnsRaw || "name:string!,price:number")).trim() || seed.columnsRaw;
    }

    seed.persist = await askYesNo("Enable persistence?", !!seed.persist);
    if (seed.persist) {
      seed.persistScope = await askEnum("Persist scope", LIVE_SCOPES, seed.persistScope || "global");
      seed.persistKey = (await askText("Persist key (blank=auto)", seed.persistKey || "")).trim() || null;
      seed.persistFields = await askCsv("Persist fields", seed.persistFields);
      const lockDef = typeof seed.persistLock === "boolean" ? seed.persistLock : true;
      seed.persistLock = await askYesNo("Use lock?", lockDef);
    }

    seed.broadcast = await askYesNo("Enable broadcast?", !!seed.broadcast);
    if (seed.broadcast) {
      seed.broadcastRoom = (await askText("Broadcast room (blank=auto)", seed.broadcastRoom || "")).trim() || null;
      seed.broadcastFields = await askCsv("Broadcast fields", seed.broadcastFields);
    }

    seed.wantsRoute = await askYesNo("Patch routes/web.js with Router.live?", !!seed.wantsRoute);
    if (seed.wantsRoute) {
      seed.routePath = (await askText("Route path", seed.routePath || "/")).trim() || "/";
      seed.room = (await askText("Route room (blank=none)", seed.room || "")).trim() || null;
      seed.propsObj = await askJson("Route props", seed.propsObj || {});
      seed.routeOnly = await askYesNo("Route-only (no component create/patch)?", !!seed.routeOnly);
    }

    seed.addMode = await askYesNo("Patch existing component (--add)?", !!seed.addMode);
    if (seed.addMode) {
      seed.addGlob = (await askText("Add glob (blank=skip)", seed.addGlob || "")).trim() || null;
    }

    return seed;
  } finally {
    rl.close();
  }
}

/* ---------------- command ---------------- */

export class MakeLiveCommand extends Command {
  constructor(app) {
    super(app);

    this.signature = "make:live {name}";
    this.description = "Create a new LiveComponent (class + .rnv view), patch routes, or patch existing components.";
  }

  async handle() {
    const argv = process.argv.slice(2);
    const flags = parseFlags(argv);

    if (flagOn(flags, "help", "h")) {
      printMakeLiveHelp();
      return;
    }

    if (flagOn(flags, "list-templates", "list")) {
      console.log(LIVE_TEMPLATES.join("\n"));
      return;
    }

    const dryRun = flagOn(flags, "dry-run", "dry");
    const force = flagOn(flags, "force", "f");
    const doPrompt = flagOn(flags, "prompt", "p", "interactive");

    let rawName = this.argument("name");

    // Allow `make:live --prompt` without a name (ask interactively)
    if (!rawName && doPrompt && isTty()) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rawName = await new Promise((r) => rl.question("Component name (e.g. Counter): ", r));
      rl.close();
      rawName = String(rawName || "").trim();
    }

    if (!rawName && !flagOn(flags, "add") && !flagOn(flags, "route-only")) {
      console.log("Usage: node raw make:live {name} [--template=counter] [--route] [--prompt] [--add]");
      return;
    }

    // --- defaults from flags ---
    let template = String(flagValue(flags, "template") || "blank").toLowerCase();
    if (!LIVE_TEMPLATES.includes(template)) template = "blank";

    let outDir = String(flagValue(flags, "dir") || "app/Http/Live");
    let viewsDir = String(flagValue(flags, "views") || "resources/views");

    const segments = splitSegments(rawName || "Component");
    const pascalSegs = segments.map(toPascal).filter(Boolean);
    const kebabSegs = segments.map(toKebab).filter(Boolean);

    const className = pascalSegs[pascalSegs.length - 1] || "LiveComponent";
    const subDir = pascalSegs.slice(0, -1);

    let componentKey =
      String(flagValue(flags, "key") || "").trim() ||
      (kebabSegs.length ? kebabSegs.join(".") : null);

    let viewName =
      String(flagValue(flags, "view") || "").trim() ||
      ("live." + (kebabSegs.length ? kebabSegs.join(".") : toKebab(className)));

    let modelName = String(flagValue(flags, "model") || "").trim() || null;
    let columnsRaw = flagValue(flags, "columns", "cols") ?? null;
    columnsRaw = columnsRaw != null ? String(columnsRaw) : null;

    // CRUD extra scaffolding (optional)
    let makeModel = flagOn(flags, "make-model", "makeModel", "model-file", "modelFile");
    let modelDir = String(flagValue(flags, "model-dir", "models-dir", "models") || "app/Models").trim() || "app/Models";

    let makeService = flagOn(flags, "make-service", "makeService", "service-file", "serviceFile", "service");
    let serviceDir = String(flagValue(flags, "service-dir", "services-dir", "services") || "app/Services").trim() || "app/Services";

    let makeRepo = flagOn(flags, "make-repo", "makeRepo", "repo-file", "repoFile", "repo");
    let repoDir = String(flagValue(flags, "repo-dir", "repos-dir", "repositories-dir", "repositories") || "app/Repositories").trim() || "app/Repositories";

    let persist = flagOn(flags, "persist");
    let persistScope = String(flagValue(flags, "scope") || "global").trim() || "global";
    if (!LIVE_SCOPES.includes(persistScope)) persistScope = "global";

    let persistKey = String(flagValue(flags, "persist-key") || "").trim() || null;
    let persistFields = parseCsv(flagValue(flags, "persist-fields")) || null;

    const persistLockRaw = flagValue(flags, "persist-lock");
    let persistLock =
      persistLockRaw === undefined
        ? undefined
        : !(String(persistLockRaw).toLowerCase() === "false" || String(persistLockRaw) === "0");

    let broadcast = flagOn(flags, "broadcast");
    let broadcastRoom = String(flagValue(flags, "broadcast-room") || "").trim() || null;
    let broadcastFields = parseCsv(flagValue(flags, "broadcast-fields")) || null;

    let wantsRoute = flagOn(flags, "route");

    // Route path controls:
    // - --path          : explicit path (single) OR prefix (multi in --add / --route-only)
    // - --path-template : pattern with placeholders: {name} {path} {class} {key}
    const pathTemplate = String(flagValue(flags, "path-template", "pathTemplate") || "").trim() || null;
    const routePathFlag = String(flagValue(flags, "path") || "").trim();
    const routePathPrefix = routePathFlag ? ensureLeadingSlash(routePathFlag) : null;

    // Primary (single) route path for THIS component name
    let routePath =
      routePathPrefix ||
      (pathTemplate
        ? applyPathTemplate(pathTemplate, {
            name: toKebab(className),
            path: kebabSegs.length ? kebabSegs.join("/") : toKebab(className),
            key: componentKey || "",
            className,
          })
        : (kebabSegs.length ? "/" + kebabSegs.join("/") : "/"));

    routePath = ensureLeadingSlash(routePath);

    let room = String(flagValue(flags, "room") || "").trim() || null;
    let propsObj = safeJson(flagValue(flags, "props")) || null;

    // Route-only explicit flag
    let routeOnly = flagOn(flags, "route-only", "only-route", "routeonly");

    // Add mode
    let addMode = flagOn(flags, "add", "patch", "update");

    // Special UX: `--add --route` with no component-change flags => route-only
    const hasConfigFlags =
      flagOn(flags, "persist") ||
      flagOn(flags, "broadcast") ||
      flagValue(flags, "scope") !== undefined ||
      flagValue(flags, "persist-key") !== undefined ||
      flagValue(flags, "persist-fields") !== undefined ||
      flagValue(flags, "persist-lock") !== undefined ||
      flagValue(flags, "broadcast-room") !== undefined ||
      flagValue(flags, "broadcast-fields") !== undefined;

    if (!routeOnly && addMode && wantsRoute && !hasConfigFlags) {
      routeOnly = true;
    }

    const importOverride = String(flagValue(flags, "import", "import-path") || "").trim() || null;

    // --- interactive override ---
    if (doPrompt) {
      const next = await promptWizard({
        template, outDir, viewsDir,
        componentKey, viewName,
        modelName, columnsRaw,
        persist, persistScope, persistKey, persistFields, persistLock,
        broadcast, broadcastRoom, broadcastFields,
        wantsRoute, routePath, room, propsObj,
        routeOnly,
        addMode,
        addGlob: null,
      });

      template = next.template ?? template;
      outDir = next.outDir ?? outDir;
      viewsDir = next.viewsDir ?? viewsDir;

      componentKey = next.componentKey ?? componentKey;
      viewName = next.viewName ?? viewName;

      modelName = next.modelName ?? modelName;
      columnsRaw = next.columnsRaw ?? columnsRaw;

      persist = next.persist ?? persist;
      persistScope = next.persistScope ?? persistScope;
      persistKey = next.persistKey ?? persistKey;
      persistFields = next.persistFields ?? persistFields;
      persistLock = next.persistLock ?? persistLock;

      broadcast = next.broadcast ?? broadcast;
      broadcastRoom = next.broadcastRoom ?? broadcastRoom;
      broadcastFields = next.broadcastFields ?? broadcastFields;

      wantsRoute = next.wantsRoute ?? wantsRoute;
      routePath = next.routePath ?? routePath;
      room = next.room ?? room;
      propsObj = next.propsObj ?? propsObj;

      routeOnly = next.routeOnly ?? routeOnly;
      addMode = next.addMode ?? addMode;

      // allow prompt-provided glob
      if (next.addGlob) {
        // append to argv-style multi flags by piggybacking
        argv.push(`--glob=${next.addGlob}`);
      }
    }

    // Ensure routePath is always a proper URL path
    routePath = ensureLeadingSlash(routePath);

    const root = resolveAppRoot(this.app) || process.cwd();
    const rootAbs = path.resolve(root);

    // ---- route-only mode (no component modifications) ----
    if (routeOnly) {
      if (!wantsRoute) wantsRoute = true;

      // If route-only + glob/file is provided, patch multiple routes (best-effort).
      const addFiles = collectMultiFlagValues(argv, "file");
      const addGlobs = collectMultiFlagValues(argv, "glob");

      const targets = resolveTargets({
        rootAbs,
        outDir,
        rawName,
        addFiles,
        addGlobs,
      });

      const routesFile = path.join(rootAbs, "routes", "web.js");

      const outDirAbs = path.resolve(rootAbs, outDir || "app/Http/Live");

      if (!targets.length) {
        // Single route patch based on name inference
        const importPath = importOverride || path.posix.join(
          "#app/Http/Live",
          ...subDir.map((s) => s.replace(/\\/g, "/")),
          `${className}.js`
        );

        const snippet = buildRouteSnippet({
          className,
          importPath,
          routePath,
          room,
          propsObj,
        });

        const res = tryPatchRoutesWeb(routesFile, snippet, { dryRun, force });
        if (res.ok) {
          console.log(`🧭 Route-only: ${res.reason} (${routesFile})`);
        } else {
          console.log(`⚠️ Route-only not patched: ${res.reason}`);
          console.log("");
          console.log("Add this manually to routes/web.js:");
          console.log("");
          console.log(snippet);
        }
        return;
      }

      // Multi-target route patch
      let patched = 0;
      for (const fileAbs of targets) {
        const info = inferRouteInfoFromFile({ fileAbs, rootAbs, outDirAbs });

        const finalImport = importOverride || info.importPath;

        // If --path was provided in --route-only multi mode, treat it as a PREFIX.
        // If --path-template was provided, expand placeholders per-component.
        const finalPath = (routePathPrefix && routePathPrefix !== "/")
          ? path.posix.join(routePathPrefix, toKebab(info.className)).replace(/\\/g, "/")
          : (pathTemplate
              ? applyPathTemplate(pathTemplate, {
                  name: toKebab(info.className),
                  path: String(info.defaultPath || "").replace(/^\//, ""),
                  key: toKebab(info.className),
                  className: info.className,
                })
              : info.defaultPath);

        const snippet = buildRouteSnippet({
          className: info.className,
          importPath: finalImport,
          routePath: finalPath.startsWith("/") ? finalPath : "/" + finalPath,
          room,
          propsObj,
        });

        const res = tryPatchRoutesWeb(routesFile, snippet, { dryRun, force });
        if (res.ok && res.changed) patched++;
      }

      console.log(`🧭 Route-only: patched ${patched}/${targets.length} route(s).`);
      return;
    }

    // ---- add mode (patch existing component(s)) ----
    if (addMode) {
      const addFiles = collectMultiFlagValues(argv, "file");
      const addGlobs = collectMultiFlagValues(argv, "glob");

      const targets = resolveTargets({
        rootAbs,
        outDir,
        rawName,
        addFiles,
        addGlobs,
      });

      if (!targets.length) {
        console.log("⚠️ --add mode: no target files found.");
        return;
      }

      const configBlock = buildConfigBlock({
        persist,
        persistScope,
        persistKey,
        persistFields,
        persistLock,
        broadcast,
        broadcastRoom,
        broadcastFields,
      });

      console.log(`🛠️  make:live --add targets: ${targets.length}`);
      let changed = 0;

      for (const fileAbs of targets) {
        let src;
        try {
          src = fs.readFileSync(fileAbs, "utf8");
        } catch (e) {
          console.log(`  - ❌ read failed: ${fileAbs}`);
          continue;
        }

        const res = patchExistingComponentSource(src, configBlock);
        if (!res.changed) {
          console.log(`  - ⏭️  ${path.relative(rootAbs, fileAbs)} (${res.reason})`);
          continue;
        }

        if (!dryRun) {
          try {
            fs.writeFileSync(fileAbs, res.out, "utf8");
          } catch {
            console.log(`  - ❌ write failed: ${fileAbs}`);
            continue;
          }
        }

        changed++;
        console.log(`  - ✅ ${path.relative(rootAbs, fileAbs)} (${res.reason})`);
      }

      console.log(dryRun ? "🧪 Dry run; no files written." : "✅ Patch complete.");

      // Optional: route patch in add mode
      if (wantsRoute) {
        const routesFile = path.join(rootAbs, "routes", "web.js");
        const outDirAbs = path.resolve(rootAbs, outDir || "app/Http/Live");

        // If multiple targets, patch one route per file (best-effort)
        let patched = 0;
        for (const fileAbs of targets) {
          const info = inferRouteInfoFromFile({ fileAbs, rootAbs, outDirAbs });
          const importPath = importOverride || info.importPath;
          const finalPath = (routePathPrefix && routePathPrefix !== "/")
            ? path.posix.join(routePathPrefix, toKebab(info.className)).replace(/\\/g, "/")
            : (pathTemplate
                ? applyPathTemplate(pathTemplate, {
                    name: toKebab(info.className),
                    path: String(info.defaultPath || "").replace(/^\//, ""),
                    key: toKebab(info.className),
                    className: info.className,
                  })
                : info.defaultPath);

          const snippet = buildRouteSnippet({
            className: info.className,
            importPath,
            routePath: finalPath.startsWith("/") ? finalPath : "/" + finalPath,
            room,
            propsObj,
          });

          const res = tryPatchRoutesWeb(routesFile, snippet, { dryRun, force });
          if (res.ok && res.changed) patched++;
        }
        console.log(`🧭 Routes patched: ${patched}/${targets.length}`);
      }

      return;
    }

    // ---- create mode (generate files) ----

    const viewRelFile = viewNameToRelFile(viewName);

    // component file
    // const componentFile = path.join(rootAbs, outDir, ...subDir, `${className}.js`);
    // ensureDir(path.dirname(componentFile));
    // if (!force) assertNotExists(componentFile);

    const componentFile = path.join(rootAbs, outDir, ...subDir, `${className}.js`);

await ensureDir(componentFile);
if (!force) await assertNotExists(componentFile);


    const componentSrc = buildComponentSource({
      className,
      componentKey,
      viewName,
      template,
      modelName,
      columns: columnsRaw,
      persist,
      persistScope,
      persistKey,
      persistFields,
      persistLock,
      broadcast,
      broadcastRoom,
      broadcastFields,
    });

    // view file
    const viewFile = viewRelFile ? path.join(rootAbs, viewsDir, viewRelFile) : null;
    // if (viewFile) {
    //   ensureDir(path.dirname(viewFile));
    //   if (!force) assertNotExists(viewFile);
    // }
    if (viewFile) {
  await ensureDir(viewFile);
  if (!force) await assertNotExists(viewFile);
}


    const viewSrc = buildViewSource({
      className,
      template,
      modelName,
      columns: columnsRaw,
    });


    // ---- optional CRUD stubs (model/service/repo) ----
    let modelFile = null;
    let modelSrc = null;

    let repoFile = null;
    let repoSrc = null;

    let serviceFile = null;
    let serviceSrc = null;

    if (template === "crud" && (makeModel || makeService || makeRepo)) {
      const normalizedCols = normalizeColumns(parseColumns(columnsRaw || ""));
      const colsForStubs = normalizedCols.length
        ? normalizedCols
        : normalizeColumns(parseColumns("name:string,active:boolean"));

      const modelClassName = toPascal(modelName || className) || toPascal(className) || "Model";

      // Model file path (even if you don't generate it, we can still point imports at this location)
      const modelFileAbs = path.join(rootAbs, modelDir, `${modelClassName}.js`);
      const repoClassName = `${modelClassName}Repo`;
      const repoFileAbs = path.join(rootAbs, repoDir, `${repoClassName}.js`);
      const serviceClassName = `${modelClassName}Service`;
      const serviceFileAbs = path.join(rootAbs, serviceDir, `${serviceClassName}.js`);

      if (makeModel) {
        modelFile = modelFileAbs;
        //ensureDir(path.dirname(modelFile));
        await ensureDir(modelFile);

        if (!force) await assertNotExists(modelFile);
        modelSrc = buildModelSource({ modelClassName, columns: colsForStubs });
      }

      if (makeRepo) {
        repoFile = repoFileAbs;
        await ensureDir(path.dirname(repoFile));
        if (!force) await assertNotExists(repoFile);

        const modelImport = relImport(repoFileAbs, modelFileAbs);
        repoSrc = buildCrudRepoSource({
          repoClassName,
          modelClassName,
          modelImport,
          columns: colsForStubs,
        });
      }

      if (makeService) {
        serviceFile = serviceFileAbs;
        await ensureDir(path.dirname(serviceFile));
        if (!force) await assertNotExists(serviceFile);

        const modelImport = relImport(serviceFileAbs, modelFileAbs);
        const repoImport = makeRepo ? relImport(serviceFileAbs, repoFileAbs) : null;

        serviceSrc = buildCrudServiceSource({
          serviceClassName,
          modelClassName,
          modelImport,
          repoClassName,
          repoImport,
        });
      }
    }

    // plan
    const planned = [
      { type: "component", file: componentFile, bytes: componentSrc.length },
      ...(viewFile ? [{ type: "view", file: viewFile, bytes: viewSrc.length }] : []),
      ...(modelFile ? [{ type: "model", file: modelFile, bytes: modelSrc.length }] : []),
      ...(repoFile ? [{ type: "repo", file: repoFile, bytes: repoSrc.length }] : []),
      ...(serviceFile ? [{ type: "service", file: serviceFile, bytes: serviceSrc.length }] : []),
    ];

    console.log(colors.green("🧩 make:live plan:"));
    planned.forEach((p) => console.log(colors.green(`  - ${p.type}: ${p.file} (${p.bytes} bytes)`)));
    // this.info(`Component [components/.rnv] created successfully.`);
    // this.warn(`Component [components/.rnv] created successfully.`);
    // this.danger(`Component [components/.rnv] created successfully.`);
    console.log(colors.green(`  - view name: ${viewName}`));
    console.log(colors.green(`  - component key: ${componentKey || "(none)"}`));
    console.log(colors.green(`  - template: ${template}`));
    if (template === "crud") {
      console.log(colors.green(`  - model: ${modelName || className}`));
      const cols = normalizeColumns(columnsRaw) || [];
      if (cols.length) console.log(colors.green(`  - columns: ${cols.map((c) => `${c.name}:${c.type}${c.required ? "!" : ""}`).join(", ")}`));
    }
    console.log(colors.green(`  - dry-run: ${dryRun ? "yes" : "no"}, force: ${force ? "yes" : "no"}`));

    if (!dryRun) {
      fs.writeFileSync(componentFile, componentSrc, "utf8");
      if (viewFile) fs.writeFileSync(viewFile, viewSrc, "utf8");
      if (modelFile && modelSrc) fs.writeFileSync(modelFile, modelSrc, "utf8");
      if (repoFile && repoSrc) fs.writeFileSync(repoFile, repoSrc, "utf8");
      if (serviceFile && serviceSrc) fs.writeFileSync(serviceFile, serviceSrc, "utf8");
      console.log(colors.green("✅ Files created."));
    } else {
      console.log(colors.green("🧪 Dry run; no files written."));
    }

    // route insertion
    if (wantsRoute) {
      const importPath =
        importOverride ||
        path.posix.join(
          "#app/Http/Live",
          ...subDir.map((s) => s.replace(/\\/g, "/")),
          `${className}.js`
        );

      const snippet = buildRouteSnippet({
        className,
        importPath,
        routePath,
        room,
        propsObj,
      });

      const routesFile = path.join(rootAbs, "routes", "web.js");
      const res = tryPatchRoutesWeb(routesFile, snippet, { dryRun, force });

      if (res.ok) {
        console.log(colors.green(`🧭 Route: ${res.reason} (${routesFile})`));
      } else {
        console.log(colors.green(`⚠️ Route not patched: ${res.reason}`));
        console.log("");
        console.log(colors.green("Add this manually to routes/web.js:"));
        console.log("");
        console.log(snippet);
      }
    } else {
      // Always print a helpful snippet
      const importPath =
        importOverride ||
        path.posix.join(
          "#app/Http/Live",
          ...subDir.map((s) => s.replace(/\\/g, "/")),
          `${className}.js`
        );

      console.log("");
      console.log(colors.green("Next step: add a route (example):"));
      console.log("");
      console.log(colors.green(buildRouteSnippet({ className, importPath, routePath, room, propsObj })));
    }

  
    process.exit(0);
  }
}