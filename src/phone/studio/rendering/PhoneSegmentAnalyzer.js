'use strict';

import { byteLength, clone } from '../support/index.js';

const GSM_BASIC = new Set(Array.from("@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\u001bÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"));
const GSM_EXTENDED = new Set(Array.from('^{}\\[~]|€'));

export class PhoneSegmentAnalyzer {
  constructor(options = {}) {
    this.encodingDetector = options.encodingDetector || null;
    this.segmentCounter = options.segmentCounter || null;
  }

  analyze(input, options = {}) {
    const text = String(input ?? '');
    const native = this._native(text, options);
    if (native) return Object.freeze({ ...native, source: 'rawnode-phone' });
    return Object.freeze(fallbackAnalysis(text, options));
  }

  _native(text, options) {
    try {
      const detector = instantiate(this.encodingDetector);
      const counter = instantiate(this.segmentCounter);
      let detected = invoke(detector, ['analyze', 'detect', 'encoding', 'getEncoding'], [text, options]);
      let counted = invoke(counter, ['analyze', 'count', 'segments', 'countSegments'], [text, { ...options, encoding: detected }]);
      if (counted == null && typeof this.segmentCounter === 'function') counted = invoke(this.segmentCounter, ['analyze', 'count', 'segments', 'countSegments'], [text, { ...options, encoding: detected }]);
      if (detected == null && typeof this.encodingDetector === 'function') detected = invoke(this.encodingDetector, ['analyze', 'detect', 'encoding', 'getEncoding'], [text, options]);
      const normalized = normalizeNative(text, detected, counted);
      return normalized?.segments > 0 ? normalized : null;
    } catch { return null; }
  }
}

function instantiate(value) {
  if (!value) return null;
  if (typeof value !== 'function') return value;
  try { return new value(); } catch { return value; }
}
function invoke(target, methods, args) {
  if (!target) return null;
  for (const name of methods) if (typeof target?.[name] === 'function') return target[name](...args);
  if (typeof target === 'function') {
    try { return target(...args); } catch { return null; }
  }
  return null;
}
function normalizeNative(text, detected, counted) {
  const source = counted && typeof counted === 'object' ? counted : {};
  const encodingSource = detected && typeof detected === 'object' ? (detected.encoding || detected.name || detected.type) : detected;
  const encoding = String(source.encoding || encodingSource || '').toUpperCase().replace(/[_ ]/g, '-');
  const segments = Number(source.segments ?? source.segmentCount ?? source.count ?? (typeof counted === 'number' ? counted : 0));
  const chars = Number(source.characters ?? source.characterCount ?? source.length ?? text.length);
  const units = Number(source.units ?? source.septets ?? source.codeUnits ?? chars);
  const perSegment = Number(source.perSegment ?? source.segmentSize ?? source.capacity ?? 0);
  if (!Number.isFinite(segments) || segments <= 0) return null;
  return {
    encoding: encoding || 'UNKNOWN',
    characters: chars,
    units,
    bytes: byteLength(text),
    segments,
    singleSegmentCapacity: Number(source.singleSegmentCapacity ?? source.singleLimit ?? perSegment) || null,
    multipartSegmentCapacity: Number(source.multipartSegmentCapacity ?? source.multiLimit ?? perSegment) || null,
    remaining: Number(source.remaining ?? source.remainingCharacters ?? 0),
    boundaries: Object.freeze(clone(source.boundaries || source.parts || [])),
  };
}
function fallbackAnalysis(text, options = {}) {
  const gsm = isGsm(text);
  const units = gsm ? gsmUnits(text) : ucs2Units(text);
  const single = gsm ? 160 : 70;
  const multi = gsm ? 153 : 67;
  const segments = units <= single ? 1 : Math.ceil(units / multi);
  const capacity = segments === 1 ? single : multi;
  return {
    encoding: gsm ? 'GSM-7' : 'UCS-2',
    characters: Array.from(text).length,
    codeUnits: text.length,
    units,
    bytes: byteLength(text),
    segments,
    singleSegmentCapacity: single,
    multipartSegmentCapacity: multi,
    remaining: Math.max(0, segments * capacity - units),
    boundaries: Object.freeze(splitSegments(text, gsm, capacity)),
    source: 'fallback',
  };
}
function isGsm(text) { for (const character of text) if (!GSM_BASIC.has(character) && !GSM_EXTENDED.has(character)) return false; return true; }
function gsmUnits(text) { let units = 0; for (const character of text) units += GSM_EXTENDED.has(character) ? 2 : 1; return units; }
function ucs2Units(text) { let units = 0; for (const character of text) units += character.length; return units; }
function splitSegments(text, gsm, capacity) {
  const output = [];
  let part = '';
  let units = 0;
  for (const character of text) {
    const weight = gsm ? (GSM_EXTENDED.has(character) ? 2 : 1) : character.length;
    if (part && units + weight > capacity) { output.push({ index: output.length, text: part, units }); part = ''; units = 0; }
    part += character; units += weight;
  }
  if (part || !output.length) output.push({ index: output.length, text: part, units });
  return output.map(Object.freeze);
}

export default PhoneSegmentAnalyzer;
