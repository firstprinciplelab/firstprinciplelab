'use strict';

import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

function studly(value) {
  return String(value || '').replace(/(^|[-_\s/]+)([a-zA-Z0-9])/g, (_m, _sep, ch) => ch.toUpperCase()).replace(/[^a-zA-Z0-9]/g, '');
}

function camel(value) {
  const name = studly(value);
  return name ? name[0].toLowerCase() + name.slice(1) : 'mark';
}

export class MakeEditorMarkCommand {
  constructor(app) {
    this.app = app;
    this.name = 'make:editor-mark';
    this.signature = 'make:editor-mark {name}';
    this.description = 'Create a RawNode Editor inline mark extension.';
  }

  async handle(args = {}) {
    const raw = args.name || args._?.[0] || 'highlight';
    const name = camel(raw);
    const className = `${studly(raw)}Mark`;
    const root = this.app?.rootPath || process.cwd();
    const dir = path.join(root, 'app', 'Editor', 'Marks');
    const file = path.join(dir, `${className}.js`);
    await mkdir(dir, { recursive: true });
    await writeFile(file, `'use strict';

export default {
  type: '${name}',
  priority: 25,
  inclusive: true,
  normalize(value) {
    return value === true ? true : undefined;
  },
  render(html) {
    return \`<mark>\${html}</mark>\`;
  },
};
`, { flag: 'wx' });
    return { ok: true, file, type: name, className, registrationTag: 'editor.mark' };
  }
}
