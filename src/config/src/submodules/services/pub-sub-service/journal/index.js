'use strict';
import fs from "fs";


// src/submodules/services/pub-sub-service/journal/index.js
// moved import for fs

function Journal(opts) {
  const o = opts || {};
  this.path = typeof o.path === 'string' ? o.path : null;
  this.rotateBytes = typeof o.rotateBytes === 'number' && o.rotateBytes > 0 ? o.rotateBytes : (16 * 1024 * 1024);
  this.fd = null;
  this.size = 0;
}

Journal.prototype.open = function open(cb) {
  if (this.path === null) { return cb && cb(null); }
  fs.open(this.path, 'a', (err, fd) => {
    if (err) { if (cb) cb(err); return; }
    this.fd = fd;
    fs.fstat(fd, (e2, st) => {
      if (e2) { if (cb) cb(e2); return; }
      this.size = st.size;
      if (cb) cb(null);
    });
  });
};

Journal.prototype.append = function append(envelope) {
  if (this.fd === null) { return; }
  const line = JSON.stringify(envelope) + '\n';
  const buf = Buffer.from(line, 'utf8');
  const self = this;
  fs.write(this.fd, buf, 0, buf.length, null, function onWrite(err, written) {
    if (err) { return; }
    self.size += written;
    if (self.size >= self.rotateBytes) {
      try { fs.fdatasync(self.fd, function onSync() { /* rotate could be added here */ }); } catch (e) {}
    }
  });
};

Journal.prototype.close = function close(cb) {
  if (this.fd === null) { if (cb) cb(null); return; }
  const fd = this.fd;
  this.fd = null;
  fs.fdatasync(fd, function onSync() {
    fs.close(fd, function onClose() { if (cb) cb(null); });
  });
};

export default Journal;
export { Journal };


