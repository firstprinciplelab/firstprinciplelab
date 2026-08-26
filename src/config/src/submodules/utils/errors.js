'use strict';

function err(code, message, meta) {
  const e = new Error(String(message));
  e.name = 'RawNodeUtilsError';
  e.code = String(code);
  if (meta !== undefined) e.meta = meta;
  // Safe JSON representation (no getters, avoids cycles)
  Object.defineProperty(e, 'toJSON', {
    value: function toJSON() {
      const out = { name: e.name, code: e.code, message: e.message };
      if (e.meta !== undefined) {
        try {
          out.meta = JSON.parse(JSON.stringify(e.meta));
        } catch (_) {
          out.meta = String(e.meta);
        }
      }
      return out;
    },
    enumerable: false
  });
  return e;
}

export default { err };
export  { err };


