'use strict';

const dicts = new Map();

/**
 * Built-in small JSON/config dictionary (deflate/deflateRaw).
 * Note: Keep tiny to avoid memory bloat.
 */
const BUILTIN_JSON_TOKENS = [
  'config','configs','env','environment','database','db','collection','username','password','secret','secrets',
  'host','hostname','port','url','uri','tls','ssl','enabled','disabled','true','false','null','retry','retries',
  'timeout','connect','read','write','pool','max','min','path','file','json','jsonc','cache','redis','memory',
  'token','apikey','key','keys','service','services','server','client','http','https','ws','wss','cluster','worker',
  'development','staging','production','default','defaults','log','logging','level','debug','info','warn','error'
];

const builtinBuffer = Buffer.from(BUILTIN_JSON_TOKENS.join(' '), 'utf8');
dicts.set('jsondict@1', builtinBuffer);

function registerDictionary(name, version, buffer) {
  if (typeof name !== 'string' || name.length === 0) throw new TypeError('Dictionary name must be non-empty string');
  if (typeof version !== 'number') throw new TypeError('Dictionary version must be a number');
  if (Buffer.isBuffer(buffer) !== true) throw new TypeError('Dictionary buffer must be a Buffer');
  dicts.set(name + '@' + String(version), Buffer.from(buffer)); // copy
}

function getDictionary(name, version) {
  return dicts.get(name + '@' + String(version));
}

function listDictionaries() {
  const out = [];
  dicts.forEach((buf, k) => {
    const at = k.lastIndexOf('@');
    out.push({ name: k.slice(0, at), version: Number(k.slice(at + 1)), size: buf.length });
  });
  return out;
}

export default {
  registerDictionary,
  getDictionary,
  listDictionaries,
  // exposed for other modules
  _builtin: { name: 'jsondict', version: 1, buffer: builtinBuffer }
};


