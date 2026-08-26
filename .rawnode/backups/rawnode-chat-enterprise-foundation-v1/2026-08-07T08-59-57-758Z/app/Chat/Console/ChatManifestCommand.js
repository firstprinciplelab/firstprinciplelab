'use strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve as resolvePath } from 'node:path';
export default class ChatManifestCommand {
  constructor(app) { this.app = app; this.signature = 'chat:manifest {--write=} {--json}'; this.description = 'Inspect or write the browser-safe RawNode Chat WebSocket protocol manifest.'; }
  async handle(options = {}) {
    const protocol = resolve(this.app, 'chat.protocol');
    const manifest = protocol?.manifest?.() || null;
    const verification = protocol?.verify?.() || null;
    const target = options.write || options['write'];
    if (target && manifest) {
      const absolute = resolvePath(this.app?.rootPath || process.cwd(), String(target));
      await mkdir(dirname(absolute), { recursive: true });
      await writeFile(absolute, render(manifest), 'utf8');
      return { ok: verification?.ok !== false, written: absolute, manifest, verification };
    }
    return { ok: verification?.ok !== false, manifest, verification };
  }
}
function render(manifest) { return `'use strict';\n\nexport default Object.freeze(${JSON.stringify(manifest, null, 2)});\n`; }
function resolve(app, key) { try { return app?.resolve?.(key); } catch { return null; } }
