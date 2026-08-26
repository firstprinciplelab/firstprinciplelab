'use strict';

import { assertPlainObject, assertSafePath, cloneSafe, deepFreeze, isPlainObject } from '../support/index.js';
import ConfigValueContract from './ConfigValueContract.js';

function strings(value) { return Object.freeze([...new Set((Array.isArray(value) ? value : value == null ? [] : [value]).map(String).map((v)=>v.trim()).filter(Boolean))]); }

export class ConfigModuleDefinition {
  static id = null;
  static version = '1.0.0';
  static namespace = null;
  static source = null;
  static coverage = 'partial';
  static values = Object.freeze({});
  static dependencies = Object.freeze([]);
  static mutation = Object.freeze({ allow:[], deny:[], requireReason:true });
  static policies = Object.freeze({});

  static describe() {
    const id = String(this.id || this.name || '').trim();
    if (!id) throw new TypeError('ConfigModuleDefinition requires a stable id.');
    const namespace = assertSafePath(this.namespace || id, 'Config namespace');
    const coverage = String(this.coverage || 'partial');
    if (!['partial','complete'].includes(coverage)) throw new TypeError(`Unsupported coverage mode [${coverage}].`);
    assertPlainObject(this.values || {}, `Config module [${id}] values`);
    const values = Object.fromEntries(Object.entries(this.values || {}).map(([path, rule]) => {
      const contract = rule instanceof ConfigValueContract ? rule : new ConfigValueContract(path, rule, namespace);
      return [contract.path, contract];
    }));
    return deepFreeze({
      kind:'module', id, version:String(this.version || '1.0.0'), namespace,
      source:String(this.source || `config/${namespace}.js`), coverage, values,
      dependencies:strings(this.dependencies),
      mutation:isPlainObject(this.mutation) ? cloneSafe(this.mutation) : {},
      policies:isPlainObject(this.policies) ? cloneSafe(this.policies) : {}, class:this,
    });
  }
}

export default ConfigModuleDefinition;
