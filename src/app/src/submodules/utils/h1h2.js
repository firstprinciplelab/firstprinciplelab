"use strict";

function isH2(req) { return req && req.httpVersionMajor >= 2; }
function isH1(req) { return !isH2(req); }

function autoHeadAllowed(methods) {
  const set = new Set(methods || []);
  if (set.has("GET") && !set.has("HEAD")) set.add("HEAD");
  return Array.from(set);
}

export default { isH1, isH2, autoHeadAllowed };
export  { isH1, isH2, autoHeadAllowed };
