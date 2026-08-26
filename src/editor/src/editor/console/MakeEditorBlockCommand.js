'use strict';

import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

function studly(value) {
  return String(value || '').replace(/(^|[-_\s/]+)([a-zA-Z0-9])/g, (_m, _sep, ch) => ch.toUpperCase()).replace(/[^a-zA-Z0-9]/g, '');
}

function kebab(value) {
  return String(value || '').replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[\s_\/]+/g, '-').replace(/[^a-zA-Z0-9-]/g, '').toLowerCase();
}

function arg(args, name, index, fallback) {
  if (args && typeof args === 'object' && !Array.isArray(args)) return args[name] ?? args._?.[index] ?? fallback;
  return Array.isArray(args) ? args[index] ?? fallback : fallback;
}

export class MakeEditorBlockCommand {
  constructor(app) {
    this.app = app;
    this.name = 'make:editor-block';
    this.signature = 'make:editor-block {name} {--client} {--test}';
    this.description = 'Create a schema-safe RawNode Editor block extension.';
    this.aliases = ['editor:make-block'];
  }

  async handle(args = {}) {
    const rawName = arg(args, 'name', 0, 'custom');
    const className = `${studly(rawName)}Block`;
    const type = kebab(rawName);
    const root = this.app?.rootPath || process.cwd();
    const serverDir = path.join(root, 'app', 'Editor', 'Blocks');
    const serverFile = path.join(serverDir, `${className}.js`);
    await mkdir(serverDir, { recursive: true });

    const payload = `'use strict';

import { escapeHtml, escapeAttr } from '#editor';

export default {
  type: '${type}',
  version: 1,
  capabilities: { selectable: true, draggable: true, text: false },

  normalize(block, schema) {
    return {
      id: String(block?.id || schema.idGenerator.create('blk')),
      type: '${type}',
      data: schema.security.sanitizeObject(block?.data || {}, {
        label: '${type} block data',
        maxBytes: schema.limits.maxBlockBytes,
      }),
    };
  },

  validate(block) {
    return block && block.type === '${type}' && block.data && typeof block.data === 'object';
  },

  renderHtml(block) {
    const title = escapeHtml(block?.data?.title || '${className}');
    return \`<section class="rn-block rn-block-${type}" data-rn-block="\${escapeAttr(block.id)}">\${title}</section>\`;
  },

  plainText(block) {
    return String(block?.data?.title || '');
  },
};
`;
    await writeFile(serverFile, payload, { flag: 'wx' });

    const files = [serverFile];
    const wantsClient = args?.client === true || args?.client === 'true';
    const wantsTest = args?.test === true || args?.test === 'true';

    if (wantsClient) {
      const clientDir = path.join(root, 'resources', 'assets', 'js', 'editor', 'blocks');
      const clientFile = path.join(clientDir, `${className}.js`);
      await mkdir(clientDir, { recursive: true });
      await writeFile(clientFile, `export default {
  type: '${type}',
  render(block, context) {
    const section = document.createElement('section');
    section.className = 'rn-block rn-block-${type}';
    section.dataset.rnBlock = block.id;
    section.textContent = String(block?.data?.title || '${className}');
    return section;
  },
};
`, { flag: 'wx' });
      files.push(clientFile);
    }

    if (wantsTest) {
      const testDir = path.join(root, 'tests', 'editor', 'blocks');
      const testFile = path.join(testDir, `${className}.test.js`);
      await mkdir(testDir, { recursive: true });
      await writeFile(testFile, `import test from 'node:test';
import assert from 'node:assert/strict';
import block from '../../../app/Editor/Blocks/${className}.js';

test('${type} block contract', () => {
  assert.equal(block.type, '${type}');
  assert.equal(typeof block.normalize, 'function');
  assert.equal(typeof block.renderHtml, 'function');
});
`, { flag: 'wx' });
      files.push(testFile);
    }

    return { ok: true, files, type, className, registrationTag: 'editor.block' };
  }
}
