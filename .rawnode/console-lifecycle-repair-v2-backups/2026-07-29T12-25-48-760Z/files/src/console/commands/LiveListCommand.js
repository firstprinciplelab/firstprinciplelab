"use strict";

import { Command } from "../Command.js";

export class LiveListCommand extends Command {
  // Supports:
  //   raw live:list
  //   raw live:list json
  //   raw live:list counter
  //   raw live:list counter json
  signature = "live:list {filter} {format}";
  description = "List registered Live component keys (live.registry)";

  async handle() {
    const info = (m) => (typeof this.info === "function" ? this.info(m) : console.log(m));
    const line = (m = "") => (typeof this.line === "function" ? this.line(m) : console.log(m));
    const error = (m) => (typeof this.error === "function" ? this.error(m) : console.error(m));

    // Ensure providers boot (so auto-registration runs in LiveServiceProvider.boot()).
    try {
      if (this.app?.boot) await this.app.boot();
    } catch (e) {
      // Still attempt to proceed; boot may already be done.
    }

    let registry;
    try {
      registry = this.app.resolve("live.registry");
    } catch (e) {
      error(`[live:list] Could not resolve "live.registry": ${e?.message || String(e)}`);
      return;
    }

    let keys = [];
    try {
      keys = typeof registry?.list === "function" ? registry.list() : [];
    } catch (e) {
      error(`[live:list] Failed to read registry keys: ${e?.message || String(e)}`);
      return;
    }

    // Normalize + sort + de-dupe
    keys = Array.from(new Set(keys.map((k) => String(k || "").trim()).filter(Boolean))).sort();

    const a = String(this.argument("filter") || "").trim();
    const b = String(this.argument("format") || "").trim();

    // Allow: `raw live:list json` (no filter)
    let filter = a;
    let format = b;
    if (filter && !format && filter.toLowerCase() === "json") {
      format = filter;
      filter = "";
    }

    if (filter) {
      const f = filter.toLowerCase();
      keys = keys.filter((k) => k.toLowerCase().includes(f));
    }

    if (String(format).toLowerCase() === "json") {
      console.log(JSON.stringify(keys, null, 2));
      return;
    }

    info(`Live registry keys (${keys.length})${filter ? ` (filter: "${filter}")` : ""}:`);
    for (const k of keys) line(` - ${k}`);

    if (!keys.length) {
      line();
      line("Tip: if you expect auto-registration, verify your live.components.paths / autoRegister config.");
    }
  }
}
