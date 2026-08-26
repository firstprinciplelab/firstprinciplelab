'use strict';

import { StorageStudioValidationError } from '../errors/StorageStudioError.js';

export class RangeResponsePlanner {
  constructor(options = {}) {
    this.maxRangeBytes = Math.max(1, Number(options.maxRangeBytes) || 512 * 1024 * 1024);
  }

  plan(header, size) {
    const total = Number(size);
    if (!header) return { partial: false, start: 0, end: Math.max(0, total - 1), length: total, status: 200 };
    if (!Number.isSafeInteger(total) || total < 0) throw new StorageStudioValidationError('A valid object size is required for range responses.');
    const value = String(header).trim();
    if (!value.startsWith('bytes=')) return { partial: false, ignored: true, start: 0, end: Math.max(0, total - 1), length: total, status: 200 };
    const ranges = value.slice(6).split(',').map((part) => part.trim()).filter(Boolean);
    if (ranges.length !== 1) throw rangeError(total, 'Multiple byte ranges are not supported.');
    const match = /^(\d*)-(\d*)$/.exec(ranges[0]);
    if (!match || (!match[1] && !match[2])) throw rangeError(total, 'Invalid byte range.');
    let start;
    let end;
    if (!match[1]) {
      const suffix = Number(match[2]);
      if (!Number.isSafeInteger(suffix) || suffix <= 0) throw rangeError(total, 'Invalid suffix range.');
      start = Math.max(0, total - suffix);
      end = Math.max(0, total - 1);
    } else {
      start = Number(match[1]);
      end = match[2] ? Number(match[2]) : Math.max(0, total - 1);
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= total || end < start) throw rangeError(total, 'Requested range is not satisfiable.');
    end = Math.min(end, total - 1);
    const length = end - start + 1;
    if (length > this.maxRangeBytes) throw new StorageStudioValidationError('Requested range exceeds the configured byte budget.', { code: 'STORAGE_RANGE_TOO_LARGE', status: 416, details: { length, maxRangeBytes: this.maxRangeBytes } });
    return { partial: true, start, end, length, total, status: 206, contentRange: `bytes ${start}-${end}/${total}` };
  }
}

function rangeError(size, message) {
  return new StorageStudioValidationError(message, { code: 'STORAGE_RANGE_NOT_SATISFIABLE', status: 416, details: { contentRange: `bytes */${size}` } });
}

export default RangeResponsePlanner;
