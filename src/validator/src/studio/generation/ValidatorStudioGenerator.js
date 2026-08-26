'use strict';

const path = require('node:path');
const { access, mkdir, writeFile } = require('node:fs/promises');
const { resolveInside } = require('../../platform/support');

function className(value) {
  const output = String(value || '').split(/[^A-Za-z0-9_$]+/).filter(Boolean).map((part) => part[0].toUpperCase() + part.slice(1)).join('');
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(output)) throw new TypeError('Generated validation definition name is invalid.');
  return output;
}
function kebab(value) { return String(value || '').replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase(); }
async function exists(file) { try { await access(file); return true; } catch { return false; } }

class ValidatorStudioGenerator {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.paths = {
      schemas: options.schemasPath || 'app/Validation/Schemas',
      rules: options.rulesPath || 'app/Validation/Rules',
      stories: options.storiesPath || 'app/Validation/Stories',
      tests: options.testsPath || 'tests/Validation',
    };
  }

  async schema(name, options = {}) {
    const ClassName = className(name); const id = options.id || kebab(name);
    const file = resolveInside(this.root, path.join(this.paths.schemas, `${ClassName}.js`), 'Validation schema path');
    return await this._write(file, `'use strict';\n\nconst { ValidationSchemaDefinition } = require('validator/studio');\n\nclass ${ClassName} extends ValidationSchemaDefinition {\n  static id = '${id}';\n  static version = '1.0.0';\n  static description = '${String(options.description || '').replaceAll("'", "\\'")}';\n  static schema = Object.freeze({\n    name: 'required|string|min:2|max:120',\n  });\n  static browser = Object.freeze({ expose: true, mode: 'hybrid' });\n}\n\nmodule.exports = ${ClassName};\nmodule.exports.${ClassName} = ${ClassName};\n`, options);
  }

  async rule(name, options = {}) {
    const ClassName = className(name); const id = options.id || kebab(name);
    const file = resolveInside(this.root, path.join(this.paths.rules, `${ClassName}.js`), 'Validation rule path');
    return await this._write(file, `'use strict';\n\nconst { ValidationRuleDefinition } = require('validator/studio');\n\nclass ${ClassName} extends ValidationRuleDefinition {\n  static id = '${id}';\n  static version = '1.0.0';\n  static description = '${String(options.description || '').replaceAll("'", "\\'")}';\n  static contract = Object.freeze({\n    targets: ['node', 'browser', 'worker'],\n    capabilities: ['portable'],\n    workerSafe: true,\n    deterministic: true,\n    privacy: 'public',\n  });\n  static rule = Object.freeze({\n    code: 'INVALID_${id.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()}',\n    message: 'The field {field} is invalid.',\n    workerSafe: true,\n    validate(value) {\n      return value !== undefined;\n    },\n  });\n}\n\nmodule.exports = ${ClassName};\nmodule.exports.${ClassName} = ${ClassName};\n`, options);
  }

  async story(name, options = {}) {
    const ClassName = className(name); const id = options.id || kebab(name); const schema = options.schema || 'example';
    const file = resolveInside(this.root, path.join(this.paths.stories, `${ClassName}.js`), 'Validation story path');
    return await this._write(file, `'use strict';\n\nconst { ValidationStoryDefinition } = require('validator/studio');\n\nclass ${ClassName} extends ValidationStoryDefinition {\n  static id = '${id}';\n  static schema = '${String(schema).replaceAll("'", "\\'")}';\n  static description = '${String(options.description || '').replaceAll("'", "\\'")}';\n  static data = Object.freeze({ name: 'RawNode' });\n  static expected = Object.freeze({ valid: true });\n}\n\nmodule.exports = ${ClassName};\nmodule.exports.${ClassName} = ${ClassName};\n`, options);
  }

  async _write(file, content, options = {}) {
    const present = await exists(file);
    if (present && options.force !== true) return { ok: false, conflict: true, file: path.relative(this.root, file).replaceAll('\\', '/') };
    if (options.dryRun === true) return { ok: true, dryRun: true, replace: present, file: path.relative(this.root, file).replaceAll('\\', '/'), content };
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content, { encoding: 'utf8', flag: options.force === true ? 'w' : 'wx', mode: 0o644 });
    return { ok: true, created: !present, replaced: present, file: path.relative(this.root, file).replaceAll('\\', '/') };
  }
}

module.exports = { ValidatorStudioGenerator, className, kebab };
