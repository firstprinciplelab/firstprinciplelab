'use strict';

import { definitionFingerprint } from './EditorDefinitionFingerprint.js';
import { deepFreeze } from '../support/index.js';

export class EditorManifestCompiler {
  constructor(options = {}) { this.compiler = options.compiler; }
  compile(definitions = [], options = {}) {
    if (!this.compiler) throw new TypeError('EditorManifestCompiler requires an EditorDefinitionCompiler.');
    const compiled = this.compiler.compileMany(definitions, options);
    const manifest = { schemaVersion: 1, generatedAt: options.generatedAt || new Date().toISOString(), framework: options.framework || { name: 'RawNode', module: 'Editor Studio' }, definitions: compiled.definitions, count: compiled.count };
    manifest.fingerprint = definitionFingerprint(manifest);
    return deepFreeze(manifest);
  }
}
export default EditorManifestCompiler;
