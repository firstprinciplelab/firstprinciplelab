'use strict';

export class MediaAttachment {
  constructor(url, options = {}) {
    this.url = String(url);
    this.contentType = options.contentType || null;
    this.name = options.name || null;
    this.size = Number.isFinite(options.size) ? Number(options.size) : null;
    Object.freeze(this);
  }
  toJSON() { return { url: this.url, contentType: this.contentType, name: this.name, size: this.size }; }
}

export default MediaAttachment;
