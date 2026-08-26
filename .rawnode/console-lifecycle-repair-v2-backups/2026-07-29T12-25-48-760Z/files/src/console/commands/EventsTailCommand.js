'use strict';

// src/console/commands/EventsTailCommand.js

import { Command } from "../Command.js";
import { parseFlags } from "../utils/GeneratorUtils.js";

function fmtCtx(ctx) {
  if (!ctx) return "ctx=n/a";
  const id = ctx.id ?? "n/a";
  const parent = ctx.parentId ?? null;
  const transport = ctx.transport ?? "n/a";
  return parent ? `ctx=${id} parent=${parent} transport=${transport}` : `ctx=${id} transport=${transport}`;
}

export class EventsTailCommand extends Command {
  signature = "events:tail";
  description = "Live tail of event dispatch diagnostics (AdvancedEventDispatcher). Ctrl+C to stop.";

  async handle() {
    const argv = process.argv.slice(2);
    const flags = parseFlags(argv);

    const showPayload = !!flags["--payload"];
    const useAny = !!flags["--any"];

    if (this.app && !this.app.isBooted) {
      await this.app.boot();
    }

    let events;
    try {
      events = this.app.resolve("events");
    } catch (e) {
      return this.error(`Unable to resolve "events": ${e?.message || e}`);
    }

    // Prefer diagnostics (much cheaper than onAny)
    const hasDiagnostics =
      events &&
      typeof events.onDiagnostic === "function" &&
      events.diagnostics &&
      typeof events.diagnostics.on === "function";

    if (!hasDiagnostics && !useAny) {
      this.warn("This EventBus does not expose diagnostics; re-run with --any or ensure AdvancedEventDispatcher is active.");
    }

    this.info("Tailing events… (Ctrl+C to stop)");
    if (hasDiagnostics) this.line("Mode: diagnostics (dispatch/slow/error)");
    else this.line("Mode: any-listener (eventName, ...args)");

    // Diagnostics mode
    if (hasDiagnostics) {
      events.onDiagnostic("dispatch", (d) => {
        // payload: { eventName, ms, errorCount, ctx }
        const eventName = d?.eventName ?? "unknown";
        const ms = typeof d?.ms === "number" ? d.ms.toFixed(3) : "n/a";
        this.line(`[dispatch] ${eventName} ${ms}ms errors=${d?.errorCount ?? 0} ${fmtCtx(d?.ctx)}`);
      });

      events.onDiagnostic("slow", (d) => {
        const eventName = d?.eventName ?? "unknown";
        const ms = typeof d?.ms === "number" ? d.ms.toFixed(3) : "n/a";
        this.warn(`[slow] ${eventName} ${ms}ms slowMs=${d?.slowMs ?? "?"} ${fmtCtx(d?.ctx)}`);
      });

      events.onDiagnostic("error", (d) => {
        const eventName = d?.eventName ?? "unknown";
        const ms = typeof d?.ms === "number" ? d.ms.toFixed(3) : "n/a";
        this.error(`[error] ${eventName} ${ms}ms errors=${d?.errorCount ?? 1} ${fmtCtx(d?.ctx)}`);
      });

      events.onDiagnostic("listener:error", (d) => {
        const eventName = d?.eventName ?? "unknown";
        this.error(`[listener:error] ${eventName} ctx=${d?.ctxId ?? "n/a"}`);
      });
    }

    // Any-mode (heavier; can print args)
    if (useAny && typeof events.onAny === "function") {
      events.onAny((eventName, ...args) => {
        if (showPayload) {
          this.line(`[any] ${eventName}`, ...args);
        } else {
          this.line(`[any] ${eventName} (args=${args.length})`);
        }
      }, { priority: -999 });
    }

    // Keep process alive until Ctrl+C
    const keepAlive = setInterval(() => {}, 1 << 30);

    const stop = () => {
      clearInterval(keepAlive);
      this.info("Stopped.");
      process.exit(0);
    };

    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  }
}
