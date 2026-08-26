
"use strict";

const CODES = {
  PARSE_ERROR: "E_PARSE",
  BAD_KEY: "E_KEY",
  INCLUDE_LOOP: "E_INCLUDE_LOOP",
  INCLUDE_FORBIDDEN: "E_INCLUDE_FORBIDDEN",
  EXPAND_CYCLE: "E_EXPAND_CYCLE",
  EXPAND_UNSET_STRICT: "E_EXPAND_UNSET_STRICT",
  SCHEMA_INVALID: "E_SCHEMA_INVALID",
  DECRYPT_MISSING_KEY: "E_DECRYPT_MISSING_KEY",
  DECRYPT_FAIL: "E_DECRYPT_FAIL",
};

function err(code, message, extra) {
  const e = new Error(message);
  e.code = code;
  if (extra && typeof extra === "object") {
    for (const k of Object.keys(extra)) e[k] = extra[k];
  }
  return e;
}

export default { CODES, err };
export { CODES, err };

