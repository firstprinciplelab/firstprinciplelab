
'use strict';
import { ProgressBar } from "../progress/index.js";
import { HookBus, PluginHost } from "../hooks/index.js";

// moved import for { ProgressBar }// moved import for { HookBus, PluginHost }

/**
 * MultiBar renders bars as a stack, top-to-bottom, reusing the same region.
 * - Coalesces draws across children.
 * - Handles interrupt() lines above the stack.
 */
class MultiBar {
  constructor(opts = {}) {
    this.stream = (opts.stream && typeof opts.stream.write === 'function') ? opts.stream : ((process.stderr && process.stderr.isTTY === true) ? process.stderr : process.stdout);
    this.tty = (this.stream && this.stream.isTTY === true) && (opts.ciMode === true ? false : true);
    this.layout = (opts.layout === 'inline') ? 'inline' : 'stack';
    this._bars = [];
    this._pending = false;
    this._bus = new HookBus();
    this._plugins = new PluginHost();
    this._plugins.applyTo(this._bus);
    this._onChildRender = this._onChildRender.bind(this);

    if (this.tty === true) this.stream.write('\x1b7'); // save cursor
  }

  hooks(h) { this._bus.add(h); return this; }
  use(p, o) { this._plugins.use(p, o); this._plugins.applyTo(this._bus); return this; }

  create(opts = {}) {
    const bar = new ProgressBar(Object.assign({}, opts, { stream: this.stream, hideCursor: true }));
    this._bars.push(bar);
    this._bus.run('onCreateBar', bar);

    return bar;
  }

  remove(bar) {
    const i = this._bars.indexOf(bar);
    if (i >= 0) this._bars.splice(i, 1);
  }

  _onChildRender() {
    if (this._pending === true) return;
    this._pending = true;
    setImmediate(() => {
      this._pending = false;
      this.render(true);
    });
  }

  interrupt(line) {
    if (this.tty === false) { this.stream.write(line + '\n'); return; }
    // Move to new line above the stack and print
    this.stream.write('\x1b8'); // restore cursor
    this.stream.write('\x1b[2K\r\n'); // clear and newline
    this.stream.write(line + '\n');
    this.render(true);
  }

  render(force) {
    if (this.tty === false) return;
    // Rebuild the whole stack
    this.stream.write('\x1b8'); // restore cursor
    for (let i = 0; i < this._bars.length; i += 1) {
      const b = this._bars[i];
      b.render(force === true);
      if (i < this._bars.length - 1) this.stream.write('\n');
    }
    // Save at top of stack again
    this.stream.write('\x1b7');
  }

  stop(clearAll) {
    if (this.tty === true) {
      this.stream.write('\x1b8'); // restore
      if (clearAll === true) {
        for (let i = 0; i < this._bars.length; i += 1) {
          this.stream.write('\x1b[2K\r\n');
        }
      } else {
        this.stream.write('\n');
      }
    }
    for (let i = 0; i < this._bars.length; i += 1) this._bars[i].stop(true);
    this._bars.length = 0;
  }
}

export default { MultiBar };
