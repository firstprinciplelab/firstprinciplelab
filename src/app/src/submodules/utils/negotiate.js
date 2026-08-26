import mime from "../mime-types/index.js";

"use strict";
// Thin wrappers around the MIME submodule (single source of truth).
// Path: /src/submodules/mime-types/index.js// moved import for mime // :contentReference[oaicite:3]{index=3}

function best(ofCandidates, { acceptHeader } = {}) { return mime.best(ofCandidates, { acceptHeader }); }
function contentType(nameOrExt) { return mime.contentType(nameOrExt); }
function headersFor(typeLike) { return mime.headers.for(typeLike); }
function parseAccept(h) { return mime.parseAccept(h); }
function negotiate(acceptHeader, offered) { return mime.negotiate(acceptHeader, offered); }
function isText(type) { return mime.isText(type); }
function isBinary(type) { return mime.isBinary(type); }
function isCompressible(type) { return mime.isCompressible(type); }

export default { best, contentType, headersFor, parseAccept, negotiate, isText, isBinary, isCompressible };
export { best, contentType, headersFor, parseAccept, negotiate, isText, isBinary, isCompressible };
