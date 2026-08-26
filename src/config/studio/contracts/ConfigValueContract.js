'use strict';

import { assertSafePath, cloneSafe, deepFreeze, isPlainObject, parseBytes, parseDuration, stableStringify } from '../support/index.js';

export const CONFIG_VALUE_TYPES = Object.freeze(['any','string','boolean','integer','number','duration','bytes','url','array','object','enum','secret-ref']);
export const CONFIG_VALUE_LIFECYCLES = Object.freeze(['bootstrap','restart','reloadable','rotatable','diagnostic']);
export const CONFIG_VALUE_SCOPES = Object.freeze(['application','tenant','request']);
export const CONFIG_MUTATION_CHANNELS = Object.freeze(['source','local','runtime','distributed']);

function list(value) {
  return Object.freeze([...new Set((Array.isArray(value) ? value : value == null ? [] : [value]).map((entry) => String(entry).trim()).filter(Boolean))]);
}

export class ConfigValueContract {
  constructor(configPath, input = {}, namespace = null) {
    const rule = typeof input === 'string' ? { type: input } : input;
    if (!isPlainObject(rule)) throw new TypeError(`Config contract [${configPath}] must be a plain object.`);
    this.path = assertSafePath(configPath, 'Config value path');
    this.fullPath = namespace ? `${assertSafePath(namespace, 'Config namespace')}.${this.path}` : this.path;
    this.type = String(rule.type || 'any');
    this.lifecycle = String(rule.lifecycle || 'restart');
    this.scope = String(rule.scope || 'application');
    if (!CONFIG_VALUE_TYPES.includes(this.type)) throw new TypeError(`Unsupported config type [${this.type}].`);
    if (!CONFIG_VALUE_LIFECYCLES.includes(this.lifecycle)) throw new TypeError(`Unsupported config lifecycle [${this.lifecycle}].`);
    if (!CONFIG_VALUE_SCOPES.includes(this.scope)) throw new TypeError(`Unsupported config scope [${this.scope}].`);
    this.required = rule.required === true;
    this.nullable = rule.nullable === true;
    this.sensitive = rule.sensitive === true || this.type === 'secret-ref';
    this.default = Object.hasOwn(rule, 'default') ? cloneSafe(rule.default) : undefined;
    if (this.sensitive && this.default !== undefined && this.default !== null) throw new TypeError(`Sensitive config [${this.fullPath}] cannot contain a literal default.`);
    this.enum = list(rule.enum);
    this.mutableBy = list(rule.mutableBy);
    for (const channel of this.mutableBy) if (!CONFIG_MUTATION_CHANNELS.includes(channel)) throw new TypeError(`Unsupported mutation channel [${channel}].`);
    this.environments = list(rule.environments);
    this.environmentInputs = list(rule.environmentInputs);
    this.dependencies = list(rule.dependencies);
    this.maxBytes = Math.max(1, Number(rule.maxBytes) || 65536);
    this.description = String(rule.description || '');
    this.customValidator = typeof rule.validate === 'function' ? rule.validate : null;
    deepFreeze(this);
  }

  validate(value, context = {}) {
    const issues = [];
    if (value === undefined) {
      if (this.required) issues.push({ code:'CONFIG_VALUE_REQUIRED', severity:'error', path:this.fullPath, message:`Config value [${this.fullPath}] is required.` });
      return issues;
    }
    if (value === null) {
      if (!this.nullable) issues.push({ code:'CONFIG_VALUE_NULL', severity:'error', path:this.fullPath, message:`Config value [${this.fullPath}] cannot be null.` });
      return issues;
    }
    let valid = true;
    switch (this.type) {
      case 'string': case 'secret-ref': valid = typeof value === 'string'; break;
      case 'boolean': valid = typeof value === 'boolean'; break;
      case 'integer': valid = Number.isSafeInteger(value); break;
      case 'number': valid = typeof value === 'number' && Number.isFinite(value); break;
      case 'duration': valid = parseDuration(value, null) !== null; break;
      case 'bytes': valid = parseBytes(value, null) !== null; break;
      case 'url': try { new URL(String(value)); valid = true; } catch { valid = false; } break;
      case 'array': valid = Array.isArray(value); break;
      case 'object': valid = isPlainObject(value); break;
      case 'enum': valid = this.enum.includes(String(value)); break;
      default: valid = true;
    }
    if (!valid) issues.push({ code:'CONFIG_VALUE_TYPE', severity:'error', path:this.fullPath, message:`Config value [${this.fullPath}] does not satisfy type [${this.type}].` });
    if (valid && this.enum.length && !this.enum.includes(String(value))) issues.push({ code:'CONFIG_VALUE_ENUM', severity:'error', path:this.fullPath, message:`Config value [${this.fullPath}] is not allowed.` });
    let bytes = Infinity;
    try { bytes = Buffer.byteLength(stableStringify(value)); } catch {}
    if (bytes > this.maxBytes) issues.push({ code:'CONFIG_VALUE_BYTES', severity:'error', path:this.fullPath, message:`Config value [${this.fullPath}] exceeds ${this.maxBytes} bytes.` });
    if (valid && this.customValidator) {
      const result = this.customValidator(value, context);
      if (result !== true && result !== undefined) issues.push({ code:'CONFIG_VALUE_CUSTOM', severity:'error', path:this.fullPath, message:typeof result === 'string' ? result : `Config value [${this.fullPath}] failed custom validation.` });
    }
    return issues;
  }

  toJSON() {
    return { path:this.path, fullPath:this.fullPath, type:this.type, lifecycle:this.lifecycle, scope:this.scope, required:this.required, nullable:this.nullable, sensitive:this.sensitive, hasDefault:this.default !== undefined, enum:[...this.enum], mutableBy:[...this.mutableBy], environments:[...this.environments], environmentInputs:[...this.environmentInputs], dependencies:[...this.dependencies], maxBytes:this.maxBytes, description:this.description };
  }
}

export default ConfigValueContract;
