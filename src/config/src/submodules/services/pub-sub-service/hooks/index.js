'use strict';


// src/submodules/services/pub-sub-service/hooks.js

function noop() {}

function HookManager() {
  this.beforePublish = [];
  this.afterPublish = [];
  this.beforeEnqueue = [];
  this.afterEnqueue = [];
  this.beforeDeliver = [];
  this.afterDeliver = [];
  this.onDrop = [];
  this.onRetry = [];
  this.onError = [];
}

HookManager.prototype.register = function register(kind, fn) {
  if (typeof this[kind] === 'undefined') {
    return this;
  }
  if (typeof fn === 'function') {
    this[kind].push(fn);
  }
  return this;
};

HookManager.prototype.run = function run(kind, ctx) {
  const arr = this[kind];
  if (!arr || arr.length === 0) {
    return;
  }
  for (let i = 0; i < arr.length; i += 1) {
    try {
      arr[i](ctx);
    } catch (err) {
      // best-effort, swallow hook errors here; PubSubService emits 'error'
      // The emitter is handled by the service to avoid cycles.
    }
  }
};

HookManager.prototype.isEmpty = function isEmpty() {
  return this.beforePublish.length === 0 &&
         this.afterPublish.length === 0 &&
         this.beforeEnqueue.length === 0 &&
         this.afterEnqueue.length === 0 &&
         this.beforeDeliver.length === 0 &&
         this.afterDeliver.length === 0 &&
         this.onDrop.length === 0 &&
         this.onRetry.length === 0 &&
         this.onError.length === 0;
};

export default HookManager;
export { HookManager };


