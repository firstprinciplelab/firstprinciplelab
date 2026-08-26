'use strict';

export class VideoInspector {
  inspect(buffer, detected = {}) {
    const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
    const contentType = detected.contentType || null;
    if (bytes.length >= 12 && bytes.subarray(4, 8).toString('ascii') === 'ftyp') {
      const majorBrand = bytes.subarray(8, 12).toString('ascii').trim();
      return Object.freeze({ kind: 'video', container: majorBrand === 'qt' ? 'quicktime' : 'iso-bmff', majorBrand, contentType, durationMs: null, width: null, height: null, requiresProcessorForDetailedMetadata: true });
    }
    if (bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) {
      return Object.freeze({ kind: 'video', container: 'ebml', contentType, durationMs: null, width: null, height: null, requiresProcessorForDetailedMetadata: true });
    }
    return Object.freeze({ kind: 'video', container: detected.container || null, contentType, durationMs: null, width: null, height: null, requiresProcessorForDetailedMetadata: true });
  }
}
export default VideoInspector;
