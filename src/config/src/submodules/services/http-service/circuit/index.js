'use strict';

function Circuit(opts) {
  const o = opts || {};
  this.failureThreshold = typeof o.failureThreshold === 'number' && o.failureThreshold > 0 ? o.failureThreshold : 5;
  this.coolDownMs = typeof o.coolDownMs === 'number' && o.coolDownMs > 0 ? o.coolDownMs : 30000;
  this.halfOpenMax = typeof o.halfOpenMax === 'number' && o.halfOpenMax > 0 ? o.halfOpenMax : 2;

  this.state = 'closed';
  this.failures = 0;
  this.nextTryAt = 0;
  this.halfOpenLeft = 0;
}

Circuit.prototype.allow = function allow() {
  const now = Date.now();
  if (this.state === 'open') {
    if (now >= this.nextTryAt) {
      this.state = 'half';
      this.halfOpenLeft = this.halfOpenMax;
      return true;
    }
    return false;
  }
  if (this.state === 'half') {
    if (this.halfOpenLeft > 0) {
      this.halfOpenLeft -= 1;
      return true;
    }
    return false;
  }
  return true;
};

Circuit.prototype.onSuccess = function onSuccess() {
  this.failures = 0;
  if (this.state !== 'closed') {
    this.state = 'closed';
  }
};

Circuit.prototype.onFailure = function onFailure() {
  this.failures += 1;
  if (this.state === 'half') {
    this.state = 'open';
    this.nextTryAt = Date.now() + this.coolDownMs;
    return;
  }
  if (this.state === 'closed' && this.failures >= this.failureThreshold) {
    this.state = 'open';
    this.nextTryAt = Date.now() + this.coolDownMs;
  }
};

export default { Circuit };
export  { Circuit };


