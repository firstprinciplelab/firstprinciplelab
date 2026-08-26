
'use strict';
import { format } from "util";


// Log capture plugin: reroutes console.* above the bar stack via interrupt()// moved import for { format }
const GKEY = Symbol.for('rn.progress.logCapture');

function LogCapturePlugin(opts = {}) {
  const methods = (Array.isArray(opts.methods) === true && opts.methods.length > 0)
    ? opts.methods
    : ['log','info','warn','error'];
  const timestamp = (opts.timestamp === true);
  const alsoStdout = (opts.alsoStdout === true);

  function ensureGlobal() {
    if (global[GKEY] === undefined) {
      global[GKEY] = {
        patched: false,
        originals: Object.create(null),
        targets: [], // array of functions (line:string)=>void
      };
    }
    return global[GKEY];
  }

  function patchConsole(G) {
    if (G.patched === true) return;
    for (let i = 0; i < methods.length; i += 1) {
      const m = methods[i];
      if (typeof console[m] !== 'function') continue;
      G.originals[m] = console[m];
      console[m] = function patchedConsoleMethod(...args) {
        try {
          const line = (timestamp === true ? new Date().toISOString() + ' ' : '') + format(...args);
          const target = (G.targets.length > 0) ? G.targets[G.targets.length - 1] : null;
          if (typeof target === 'function') {
            setImmediate(() => target(line)); // event-loop friendly
          } else {
            // Fallback if no active bars
            process.stderr.write(line + '\n');
          }
          if (alsoStdout === true) {
            G.originals[m].apply(console, args);
          }
        } catch (e) {
          try { G.originals[m].apply(console, args); } catch (_) {}
        }
      };
    }
    G.patched = true;
  }

  function unpatchConsole(G) {
    if (G.patched !== true) return;
    const keys = Object.keys(G.originals);
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (typeof G.originals[k] === 'function') console[k] = G.originals[k];
    }
    G.patched = false;
  }

  function addTarget(G, fn) {
    G.targets.push(fn);
    patchConsole(G);
  }
  function removeTarget(G, fn) {
    const idx = G.targets.indexOf(fn);
    if (idx >= 0) G.targets.splice(idx, 1);
    if (G.targets.length === 0) unpatchConsole(G);
  }

  return {
    name: 'log-capture',
    setup(target) {
      const G = ensureGlobal();

      const interrupt = (line) => {
        if (target !== undefined && target !== null && typeof target.interrupt === 'function') {
          target.interrupt(line);
        } else if (target !== undefined && target !== null && typeof target.create === 'function' && typeof target.interrupt === 'function') {
          // MultiBar manager
          target.interrupt(line);
        } else {
          process.stderr.write(line + '\n');
        }
      };

      addTarget(G, interrupt);

      if (target !== undefined && target !== null && typeof target.hooks === 'function') {
        target.hooks({
          onStop() { removeTarget(G, interrupt); }
        });
      }

      // Optional manual disable() for user control
      this.disable = () => removeTarget(G, interrupt);
    }
  };
}

export default { LogCapturePlugin };
