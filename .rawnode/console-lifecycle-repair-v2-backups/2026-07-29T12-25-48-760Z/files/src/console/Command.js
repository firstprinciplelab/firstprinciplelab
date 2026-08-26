"use strict";

// src/console/Command.js

import { EventEmitter } from "node:events";

export class Command extends EventEmitter {
    constructor(app) {
        super();
        this.app = app;
        this.signature = "";
        this.description = "";
        this.args = {};

        this._quiet = false;
        this._verbose = false;
        this._startTime = 0n;

        // Auto color detection
        this._colorsEnabled = !process.env.NO_COLOR && !process.env.CI && process.stdout && process.stdout.isTTY;
    }

    /**
     * Parse the signature and extract arguments from input.
     * @param {string[]} inputArgs - process.argv.slice(2)
     */
    parse(inputArgs) {
        const signatureParts = String(this.signature || "").trim().split(/\s+/);
        const commandName = signatureParts[0];

        // Reset per-run state
        this.args = Object.create(null);
        this.flags = Object.create(null);
        // Preserve the invocation for command-specific option parsers. This is
        // especially important for programmatic app.runCommand() calls where
        // process.argv does not contain the command being executed.
        this._inputArgs = Array.isArray(inputArgs) ? [...inputArgs] : [];

        // If it doesn't match, don't parse further
        if (commandName !== inputArgs?.[0]) return false;

        // Split argv into positionals + flags
        const positionals = [];

        for (let i = 1; i < (inputArgs?.length || 0); i++) {
            const arg = inputArgs[i];
            if (typeof arg !== "string" || !arg) continue;

            if (arg.startsWith("--")) {
                const raw = arg.slice(2);
                if (!raw) continue;
                const [k, v] = raw.split("=");
                this.flags[k] = v === undefined ? true : v;
                continue;
            }

            // (Optional) short flags: -q -v -f
            if (arg.startsWith("-") && arg.length > 1 && !arg.startsWith("--")) {
                const chars = arg.slice(1).split("");
                for (const c of chars) this.flags[c] = true;
                continue;
            }

            positionals.push(arg);
        }

        // Assign positionals to signature placeholders
        let posIndex = 0;
        for (const part of signatureParts.slice(1)) {
            if (part.startsWith("{") && part.endsWith("}")) {
                const key = part.slice(1, -1);
                this.args[key] = positionals[posIndex++];
            }
        }

        return true;
    }


    // ==========================================================
    // PROMPT UTILITIES
    // ==========================================================

    async ask(question, defaultValue = "") {
        if (!process.stdin.isTTY) return defaultValue;

        const readline = await import("node:readline");
        const rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout,
        });

        return new Promise((resolve) => {
            const suffix = defaultValue ? ` (${defaultValue})` : "";
            rl.question(`${question}${suffix}: `, (answer) => {
                rl.close();
                const val = answer.trim();
                resolve(val || defaultValue);
            });
        });
    }

    async confirm(question, defaultValue = false) {
        const hint = defaultValue ? "Y/n" : "y/N";
        const answer = await this.ask(`${question} (${hint})`);
        if (!answer) return defaultValue;
        const s = answer.toLowerCase();
        return s === "y" || s === "yes" || s === "true" || s === "1";
    }

    async select(question, choices = []) {
        if (!Array.isArray(choices) || choices.length === 0) {
            throw new Error("select() requires non-empty choices array");
        }

        this.line("");
        this.line(question);

        choices.forEach((choice, index) => {
            this.line(`  ${index + 1}) ${choice}`);
        });

        const answer = await this.ask("Select option");
        const index = Number(answer) - 1;

        if (!Number.isFinite(index) || index < 0 || index >= choices.length) {
            return choices[0];
        }

        return choices[index];
    }

    /**
     * Get an argument value.
     */
    argument(key) {
        return this.args[key];
    }

    /**
     * Abstract handle method.
     */
    async handle() {
        throw new Error("Command must implement handle()");
    }

    // ==========================================================
    // LOW-LEVEL STYLE HELPERS (RETURN STRING, DO NOT PRINT)
    // ==========================================================

    _style(code, string) {
        if (!this._colorsEnabled) return String(string);
        return `\x1b[${code}m${string}\x1b[0m`;
    }

    red(s) {
        return this._style("0;31", s);
    }
    green(s) {
        return this._style("0;32", s);
    }
    yellow(s) {
        return this._style("0;33", s);
    }
    blue(s) {
        return this._style("0;34", s);
    }
    magenta(s) {
        return this._style("0;35", s);
    }
    cyan(s) {
        return this._style("0;36", s);
    }
    white(s) {
        return this._style("0;37", s);
    }
    gray(s) {
        return this._style("90", s);
    }

    bold(s) {
        return this._style("1", s);
    }
    italic(s) {
        return this._style("3", s);
    }
    underline(s) {
        return this._style("4", s);
    }
    inverse(s) {
        return this._style("7", s);
    }

    bgRed(s) {
        return this._style("41", s);
    }
    bgGreen(s) {
        return this._style("42", s);
    }
    bgYellow(s) {
        return this._style("43", s);
    }
    bgBlue(s) {
        return this._style("44", s);
    }
    bgMagenta(s) {
        return this._style("45", s);
    }
    bgCyan(s) {
        return this._style("46", s);
    }
    bgWhite(s) {
        return this._style("47", s);
    }

    // ==========================================================
    // SEMANTIC OUTPUT METHODS (PRINT WITH MEANING)
    // ==========================================================

    info(msg) {
        if (this._quiet) return;
        console.log(this.cyan(`ℹ ${msg}`));
    }

    success(msg) {
        if (this._quiet) return;
        console.log(this.green(`✔ ${msg}`));
    }

    warning(msg) {
        if (this._quiet) return;
        console.log(this.yellow(`⚠ ${msg}`));
    }

    error(msg) {
        console.error(this.red(`✖ ${msg}`));
    }

    critical(msg) {
        console.error(this.bold(this.bgRed(" CRITICAL ")) + " " + this.red(msg));
    }

    debug(msg) {
        if (!this._verbose || this._quiet) return;
        console.log(this.gray(msg));
    }

    highlight(msg) {
        console.log(this.bold(this.magenta(msg)));
    }

    section(title) {
        if (this._quiet) return;
        console.log("");
        console.log(this.bold(this.blue(title)));
        console.log(this.blue("─".repeat(title.length)));
    }

    line(msg = "") {
        console.log(msg);
    }

    // ==========================================================
    // VERBOSITY + TIMING
    // ==========================================================

    setVerbosity({ quiet = false, verbose = false } = {}) {
        this._quiet = quiet;
        this._verbose = verbose;
    }

    _startTimer() {
        this._startTime = process.hrtime.bigint();
    }

    _doneTimer() {
        if (this._quiet) return;
        const end = process.hrtime.bigint();
        const ms = Number(end - this._startTime) / 1e6;
        console.log(this.gray(`\nCompleted in ${ms.toFixed(2)}ms`));
    }

    verbose(msg) {
        if (!this._verbose || this._quiet) return;
        console.log(this.gray(msg));
    }

    // ==========================================================
    // TABLE RENDERING
    // ==========================================================

    table(rows = []) {
        if (!Array.isArray(rows) || rows.length === 0) return;

        const colWidths = [];

        rows.forEach((row) => {
            row.forEach((cell, i) => {
                const len = String(cell).length;
                colWidths[i] = Math.max(colWidths[i] || 0, len);
            });
        });

        rows.forEach((row, rowIndex) => {
            const line = row
                .map((cell, i) => {
                    const padded = String(cell).padEnd(colWidths[i]);
                    return padded;
                })
                .join("  ");

            console.log(line);

            if (rowIndex === 0) {
                console.log(colWidths.map((w) => "-".repeat(w)).join("  "));
            }
        });
    }

    // ==========================================================
    // PROGRESS BAR
    // ==========================================================

    progress(total = 100) {
        let current = 0;

        return {
            tick: (step = 1) => {
                if (this._quiet) return;

                current += step;
                const percent = Math.min(100, Math.floor((current / total) * 100));
                const width = 30;
                const filled = Math.floor((percent / 100) * width);
                const bar = "█".repeat(filled) + "-".repeat(width - filled);
                process.stdout.write(`\r[${bar}] ${percent}%`);
                if (percent >= 100) process.stdout.write("\n");
            },
        };
    }
}

