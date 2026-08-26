'use strict';

import { detectEncoding } from './EncodingDetector.mjs';

export function countSegments(text, forcedEncoding = null) {
  const detected = detectEncoding(text);
  const encoding = forcedEncoding === 'unicode' || forcedEncoding === 'ucs-2' ? 'ucs-2' : forcedEncoding === 'gsm-7' ? 'gsm-7' : detected.encoding;
  const units = encoding === 'gsm-7' ? detected.units : String(text || '').length;
  const single = encoding === 'gsm-7' ? 160 : 70;
  const multipart = encoding === 'gsm-7' ? 153 : 67;
  const segments = units <= single ? 1 : Math.ceil(units / multipart);
  return { encoding, units, segments, charactersPerSegment: segments === 1 ? single : multipart };
}

export default countSegments;
