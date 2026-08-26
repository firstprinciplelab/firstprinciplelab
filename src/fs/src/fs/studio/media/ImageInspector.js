'use strict';

export class ImageInspector {
  inspect(buffer, detected = {}) {
    const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
    const type = detected.contentType || '';
    if (type === 'image/png') return inspectPng(bytes);
    if (type === 'image/gif') return inspectGif(bytes);
    if (type === 'image/jpeg') return inspectJpeg(bytes);
    if (type === 'image/webp') return inspectWebp(bytes);
    if (type === 'image/svg+xml') return inspectSvg(bytes, detected);
    return { kind: 'image', width: null, height: null, animated: null, format: type || null };
  }
}

function inspectPng(bytes) {
  if (bytes.length < 24) return result('png');
  return result('png', bytes.readUInt32BE(16), bytes.readUInt32BE(20), false);
}
function inspectGif(bytes) {
  if (bytes.length < 10) return result('gif');
  const text = bytes.toString('binary');
  const frames = (text.match(/\x2c/g) || []).length;
  return result('gif', bytes.readUInt16LE(6), bytes.readUInt16LE(8), frames > 1, { frames: frames || null });
}
function inspectJpeg(bytes) {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) { offset += 1; continue; }
    const marker = bytes[offset + 1];
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return result('jpeg', bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5), false, { progressive: marker === 0xc2 });
    }
    const length = bytes.readUInt16BE(offset + 2);
    if (!length || length < 2) break;
    offset += 2 + length;
  }
  return result('jpeg');
}
function inspectWebp(bytes) {
  if (bytes.length < 30) return result('webp');
  const chunk = bytes.subarray(12, 16).toString('ascii');
  if (chunk === 'VP8X') {
    const flags = bytes[20];
    const width = 1 + bytes.readUIntLE(24, 3);
    const height = 1 + bytes.readUIntLE(27, 3);
    return result('webp', width, height, (flags & 0x02) !== 0, { alpha: (flags & 0x10) !== 0 });
  }
  if (chunk === 'VP8L' && bytes.length >= 25) {
    const bits = bytes.readUInt32LE(21);
    return result('webp', (bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1, false, { lossless: true });
  }
  return result('webp');
}
function inspectSvg(bytes, detected) {
  const text = bytes.subarray(0, Math.min(bytes.length, 64 * 1024)).toString('utf8');
  const svg = text.match(/<svg\b([^>]*)>/i)?.[1] || '';
  const width = dimension(svg.match(/\bwidth\s*=\s*['"]([^'"]+)/i)?.[1]);
  const height = dimension(svg.match(/\bheight\s*=\s*['"]([^'"]+)/i)?.[1]);
  const viewBox = svg.match(/\bviewBox\s*=\s*['"]([^'"]+)/i)?.[1]?.trim() || null;
  return result('svg', width, height, false, { viewBox, activeContent: detected.activeContent === true });
}
function dimension(value) { const number = Number.parseFloat(String(value || '')); return Number.isFinite(number) && number >= 0 ? number : null; }
function result(format, width = null, height = null, animated = null, extra = {}) { return Object.freeze({ kind: 'image', format, width, height, pixels: width && height ? width * height : null, animated, ...extra }); }
export default ImageInspector;
