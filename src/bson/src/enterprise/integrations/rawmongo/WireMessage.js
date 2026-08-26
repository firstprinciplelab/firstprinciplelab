'use strict';

const process = require('node:process');
const { Buffer } = require('node:buffer');

function asBufferView(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
  throw new TypeError('WireMessage segments must be Buffer or Uint8Array values');
}

class WireMessage {
  #released = false;
  #releases;

  constructor(options = {}) {
    const segments = (options.segments || [])
      .filter((segment) => segment?.byteLength > 0)
      .map(asBufferView);
    if (!segments.length) throw new TypeError('WireMessage requires at least one segment');

    this.requestId = options.requestId ?? null;
    this.flags = options.flags ?? 0;
    this.segments = Object.freeze(segments);
    this.byteLength = segments.reduce((sum, segment) => sum + segment.byteLength, 0);
    this.#releases = Array.isArray(options.releases)
      ? options.releases.filter((release) => typeof release === 'function')
      : [];
  }

  get released() { return this.#released; }

  #assertAvailable() {
    if (this.#released) throw new Error('WireMessage segments have been released');
  }

  release() {
    if (this.#released) return false;
    this.#released = true;
    const releases = this.#releases;
    this.#releases = [];
    let firstError = null;
    for (const release of releases) {
      try { release(); }
      catch (error) { firstError ||= error; }
    }
    if (firstError) throw firstError;
    return true;
  }

  toBuffer(options = {}) {
    this.#assertAvailable();
    const output = Buffer.allocUnsafe(this.byteLength);
    let offset = 0;
    for (const segment of this.segments) {
      segment.copy(output, offset);
      offset += segment.byteLength;
    }
    if (options.release === true) this.release();
    return output;
  }

  writeTo(socket, options = {}) {
    this.#assertAvailable();
    if (!socket || typeof socket.write !== 'function') {
      throw new TypeError('A writable socket is required');
    }
    if (socket.destroyed || socket.writableEnded) {
      throw new Error('Cannot write an OP_MSG to a closed socket');
    }

    const canCork = typeof socket.cork === 'function' && typeof socket.uncork === 'function';
    let accepted = true;
    if (canCork) socket.cork();
    try {
      for (let index = 0; index < this.segments.length; index++) {
        const isLast = index === this.segments.length - 1;
        const callback = isLast && options.releaseOnFlush === true
          ? (error) => {
              try { this.release(); }
              finally { if (error && typeof socket.destroy === 'function') socket.destroy(error); }
            }
          : undefined;
        if (socket.write(this.segments[index], callback) === false) accepted = false;
      }
    } catch (error) {
      if (options.releaseOnError !== false) this.release();
      throw error;
    } finally {
      if (canCork) {
        process.nextTick(() => {
          if (!socket.destroyed && !socket.writableEnded) socket.uncork();
        });
      }
    }
    return accepted;
  }

  writeToAsync(socket, options = {}) {
    this.#assertAvailable();
    if (!socket || typeof socket.write !== 'function') {
      return Promise.reject(new TypeError('A writable socket is required'));
    }
    if (socket.destroyed || socket.writableEnded) {
      return Promise.reject(new Error('Cannot write an OP_MSG to a closed socket'));
    }
    if (options.signal?.aborted) {
      return Promise.reject(options.signal.reason || new Error('Wire write aborted'));
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        socket.off?.('error', onError);
        socket.off?.('close', onClose);
        options.signal?.removeEventListener?.('abort', onAbort);
      };
      const finish = (error) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (options.release !== false) {
          try { this.release(); }
          catch (releaseError) { error ||= releaseError; }
        }
        if (error) reject(error);
        else resolve(true);
      };
      const onError = (error) => finish(error);
      const onClose = () => finish(new Error('Socket closed before OP_MSG flush completed'));
      const onAbort = () => finish(options.signal.reason || new Error('Wire write aborted'));

      socket.once?.('error', onError);
      socket.once?.('close', onClose);
      options.signal?.addEventListener?.('abort', onAbort, { once: true });

      const canCork = typeof socket.cork === 'function' && typeof socket.uncork === 'function';
      if (canCork) socket.cork();
      try {
        for (let index = 0; index < this.segments.length; index++) {
          const isLast = index === this.segments.length - 1;
          socket.write(this.segments[index], isLast ? finish : undefined);
        }
      } catch (error) {
        finish(error);
      } finally {
        if (canCork) {
          process.nextTick(() => {
            if (!socket.destroyed && !socket.writableEnded) socket.uncork();
          });
        }
      }
    });
  }

  dispose() { return this.release(); }
}

module.exports = { WireMessage };
