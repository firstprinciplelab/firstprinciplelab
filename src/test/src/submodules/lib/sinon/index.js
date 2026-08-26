
"use strict";

// src/submodules/lib/sinon.js

const { clearSpies } = require("./mock");
const { stubTimers } = require("node:timers"); // assume stubTimers moved here
function useFakeTimers() {
    const api = stubTimers();
    return {
        tick(ms) {
            api.getTimeouts().forEach((t) => t.fn());
        },
        restore: api.restore,
    };
}
function stub(obj, method) {
    if (!obj || typeof obj[method] !== "function") throw new Error(`No method ${method}`);
    const orig = obj[method];
    const stubFn = function (...args) {
        return stubFn.behavior(...args);
    };
    stubFn.calls = [];
    stubFn.callsFake = (f) => (stubFn.behavior = f);
    stubFn.resolves = (v) => (stubFn.behavior = () => Promise.resolve(v));
    stubFn.rejects = (e) => (stubFn.behavior = () => Promise.reject(e));
    stubFn.behavior = () => {};
    obj[method] = stubFn;
    clearSpies();
    return { stub: stubFn, restore: () => (obj[method] = orig) };
}
module.exports = { useFakeTimers, stub };
