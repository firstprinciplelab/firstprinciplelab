"use strict";

const DEFAULTS = Object.freeze({
  headersBytes: 8 * 1024,
  headerCount: 100,
  bodyBytes: "1mb",
  jsonBytes: "1mb",
  formBytes: "1mb",
  fieldsMax: 1024,
  timeouts: {
    headers: "10s",
    body: "30s",
    idle: "5s",
    keepAlive: "75s",
  },
});

export default DEFAULTS ;
export  { DEFAULTS };

