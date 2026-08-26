'use strict';

import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

export class MakeEditorPolicyCommand {
  constructor(app) {
    this.app = app;
    this.name = 'make:editor-policy';
    this.signature = 'make:editor-policy {name=EditorPolicy}';
    this.description = 'Create a deny-by-default RawNode Editor authorization policy.';
  }

  async handle(args = {}) {
    const raw = String(args.name || args._?.[0] || 'EditorPolicy').replace(/[^a-zA-Z0-9_$]/g, '');
    const className = raw.endsWith('Policy') ? raw : `${raw}Policy`;
    const root = this.app?.rootPath || process.cwd();
    const dir = path.join(root, 'app', 'Editor', 'Policies');
    const file = path.join(dir, `${className}.js`);
    await mkdir(dir, { recursive: true });
    await writeFile(file, `'use strict';

export default class ${className} {
  async authorize(action, resource, context) {
    const actor = context?.actor || context?.user;
    if (!actor) return false;

    // Keep tenant boundaries fail-closed.
    if (resource?.tenantId && context?.tenantId && String(resource.tenantId) !== String(context.tenantId)) {
      return false;
    }

    if (typeof actor.can === 'function') {
      return actor.can(action, resource, context);
    }

    return false;
  }
}
`, { flag: 'wx' });
    return { ok: true, file, className, binding: 'editor.policy' };
  }
}
