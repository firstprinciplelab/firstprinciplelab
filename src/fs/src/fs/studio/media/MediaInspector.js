'use strict';

import ContentTypeDetector from './ContentTypeDetector.js';
import ImageInspector from './ImageInspector.js';
import VideoInspector from './VideoInspector.js';
import DocumentInspector from './DocumentInspector.js';
import { streamToBuffer } from '../support/index.js';

export class MediaInspector {
  constructor(options = {}) {
    this.detector = options.detector || new ContentTypeDetector();
    this.image = options.image || new ImageInspector();
    this.video = options.video || new VideoInspector();
    this.document = options.document || new DocumentInspector();
    this.sampleBytes = Number(options.sampleBytes || 256 * 1024);
  }

  inspect(buffer, options = {}) { return this.inspectBuffer(buffer, options); }

  inspectBuffer(buffer, options = {}) {
    const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
    const detected = this.detector.detect(bytes, options);
    let details = null;
    if (detected.contentType.startsWith('image/')) details = this.image.inspect(bytes, detected);
    else if (detected.contentType.startsWith('video/')) details = this.video.inspect(bytes, detected);
    else if (detected.contentType.startsWith('audio/')) details = { kind: 'audio', contentType: detected.contentType, detailedMetadata: false };
    else details = this.document.inspect(bytes, detected);
    return Object.freeze({ ...detected, details, sampledBytes: bytes.length });
  }

  async inspectStream(stream, options = {}) {
    const buffer = await streamToBuffer(stream, { maxBytes: options.maxBytes || this.sampleBytes });
    return this.inspectBuffer(buffer, options);
  }
}

export default MediaInspector;
