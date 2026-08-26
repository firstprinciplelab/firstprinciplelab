'use strict';

import { deepFreeze, isPlainObject, stableStringify } from '../support/index.js';

const TYPES = new Set(['any','string','boolean','integer','number','array','object','url','email','uuid']);

export class WebSocketVariableContract {
  constructor(name, input = {}) {
    const rule = typeof input === 'string' ? { type: input } : input;
    if (!isPlainObject(rule)) throw new TypeError(`WebSocket variable [${name}] must be a plain object.`);
    this.name = String(name);
    this.type = String(rule.type || 'any');
    if (!TYPES.has(this.type)) throw new TypeError(`Unsupported WebSocket variable type [${this.type}].`);
    this.required = rule.required === true;
    this.nullable = rule.nullable === true;
    this.sensitive = rule.sensitive === true;
    this.default = Object.hasOwn(rule,'default') ? rule.default : undefined;
    this.maxBytes = Math.max(1, Number(rule.maxBytes) || 1_048_576);
    this.minimum = Number.isFinite(Number(rule.minimum)) ? Number(rule.minimum) : null;
    this.maximum = Number.isFinite(Number(rule.maximum)) ? Number(rule.maximum) : null;
    this.pattern = rule.pattern ? new RegExp(String(rule.pattern)) : null;
    deepFreeze(this);
  }

  validate(value) {
    const issues=[];
    if (value === undefined) { if (this.required) issues.push(this.issue('WS_VARIABLE_REQUIRED',`Variable [${this.name}] is required.`)); return issues; }
    if (value === null) { if (!this.nullable) issues.push(this.issue('WS_VARIABLE_NULL',`Variable [${this.name}] cannot be null.`)); return issues; }
    let valid=true;
    if (this.type === 'string') valid=typeof value === 'string';
    else if (this.type === 'boolean') valid=typeof value === 'boolean';
    else if (this.type === 'integer') valid=Number.isSafeInteger(value);
    else if (this.type === 'number') valid=typeof value === 'number' && Number.isFinite(value);
    else if (this.type === 'array') valid=Array.isArray(value);
    else if (this.type === 'object') valid=isPlainObject(value);
    else if (this.type === 'url') { try { new URL(String(value)); valid=true; } catch { valid=false; } }
    else if (this.type === 'email') valid=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value));
    else if (this.type === 'uuid') valid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value));
    if (!valid) return [this.issue('WS_VARIABLE_TYPE',`Variable [${this.name}] does not satisfy type [${this.type}].`)];
    if (Buffer.byteLength(stableStringify(value)) > this.maxBytes) issues.push(this.issue('WS_VARIABLE_BYTES',`Variable [${this.name}] exceeds ${this.maxBytes} bytes.`));
    if (this.minimum != null && Number(value) < this.minimum) issues.push(this.issue('WS_VARIABLE_MINIMUM',`Variable [${this.name}] is below its minimum.`));
    if (this.maximum != null && Number(value) > this.maximum) issues.push(this.issue('WS_VARIABLE_MAXIMUM',`Variable [${this.name}] exceeds its maximum.`));
    if (this.pattern && !this.pattern.test(String(value))) issues.push(this.issue('WS_VARIABLE_PATTERN',`Variable [${this.name}] does not match its pattern.`));
    return issues;
  }

  issue(code,message){ return { code, severity:'error', variable:this.name, message }; }
  toJSON(){ return { name:this.name,type:this.type,required:this.required,nullable:this.nullable,sensitive:this.sensitive,hasDefault:this.default!==undefined,maxBytes:this.maxBytes,minimum:this.minimum,maximum:this.maximum,pattern:this.pattern?.source||null }; }
}

export default WebSocketVariableContract;
