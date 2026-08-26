'use strict';

// src/view/markdown/extensions.js

/**
 * Zero-dependency markdown extension pipeline. It is intentionally text-in/text-out
 * so existing parser behavior remains the default.
 */
export class MarkdownPipeline {
  constructor(options = {}) {
    this.extensions = new Map();
    this.transforms = {
      beforeParse: [],
      afterHtml: [],
      afterCompile: [],
    };

    for (const ext of options.extensions || []) this.extension(ext);
  }

  extension(name, extension = true) {
    if (!name) return this;
    if (typeof name === 'object') {
      const extName = name.name || `extension:${this.extensions.size + 1}`;
      this.extensions.set(extName, name);
      this._registerExtensionHooks(name);
      return this;
    }

    if (extension && typeof extension === 'object') {
      this.extensions.set(String(name), extension);
      this._registerExtensionHooks(extension);
      return this;
    }

    const builtin = builtinMarkdownExtension(String(name));
    if (builtin) {
      this.extensions.set(String(name), builtin);
      this._registerExtensionHooks(builtin);
    }

    return this;
  }

  transform(stage, fn) {
    if (!this.transforms[stage]) throw new Error(`[rawnode-markdown] Unknown transform stage "${stage}".`);
    if (typeof fn !== 'function') throw new Error('[rawnode-markdown] transform requires a function.');
    this.transforms[stage].push(fn);
    return this;
  }

  async run(stage, value, context = {}) {
    let out = value;
    for (const fn of this.transforms[stage] || []) {
      const next = await fn(out, context);
      if (next !== undefined) out = next;
    }
    return out;
  }

  _registerExtensionHooks(extension) {
    for (const stage of Object.keys(this.transforms)) {
      if (typeof extension[stage] === 'function') this.transform(stage, extension[stage].bind(extension));
    }
  }
}

function builtinMarkdownExtension(name) {
  if (name === 'admonitions') {
    return {
      name,
      beforeParse(markdown) {
        return String(markdown ?? '').replace(/^>\s*\[!(NOTE|INFO|TIP|SUCCESS|WARN|WARNING|CAUTION|DANGER|ERROR)\]\s*(.*)$/gim, (_m, kind, rest) => {
          const normalized = String(kind).toLowerCase();
          return `> <rawnode-admonition type="${normalized}">${rest}`;
        });
      },
    };
  }

  if (name === 'taskLists') {
    return {
      name,
      beforeParse(markdown) {
        return String(markdown ?? '')
          .replace(/^- \[ \] /gm, '- <input type="checkbox" disabled> ')
          .replace(/^- \[x\] /gim, '- <input type="checkbox" checked disabled> ');
      },
    };
  }

  if (name === 'codeTabs') {
    return {
      name,
      beforeParse(markdown) {
        return String(markdown ?? '').replace(/^::tabs\s*$/gm, '<rawnode-code-tabs>').replace(/^::endtabs\s*$/gm, '</rawnode-code-tabs>');
      },
    };
  }

  return null;
}

export default MarkdownPipeline;
