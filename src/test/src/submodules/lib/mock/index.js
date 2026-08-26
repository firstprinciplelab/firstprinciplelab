
"use strict";

// src/submodules/lib/mock.js

const _restores = [];
function spyOn(obj, method) {
    if (!obj || typeof obj[method] !== "function") throw new Error(`No method ${method}`);
    const orig = obj[method];
    function spy(...args) {
        spy.calls.push(args);
        return orig.apply(this, args);
    }
    spy.calls = [];
    spy.reset = () => (spy.calls.length = 0);
    obj[method] = spy;
    const restore = () => (obj[method] = orig);
    _restores.push(restore);
    return { spy, restore };
}
function clearSpies() {
    while (_restores.length) {
        const r = _restores.pop();
        try {
            r();
        } catch {}
    }
}
function deepStub(obj) {
    if (!obj || typeof obj !== "object") throw new Error("deepStub requires object");
    function rec(o) {
        Object.keys(o).forEach((k) => {
            const v = o[k];
            if (typeof v === "function") {
                spyOn(o, k);
            } else if (v && typeof v === "object") {
                rec(v);
            }
        });
    }
    rec(obj);
}
module.exports = { spyOn, clearSpies, deepStub };
